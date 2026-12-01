/**
 * Cycle de vie des projets : brouillon → validation → activation, contrôle des transitions de statut et approbations par rôle.
 * Sans cycle de vie actif, les statuts restent libres (comportement historique). Un cycle de vie n'est activable que s'il est
 * valide ET compatible avec les statuts des projets existants. Toute évolution conserve la version précédente de la configuration.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { captureInto } from './config-versions.js';
import { defaultLifecycle, diffLifecycles, evaluateTransition, validateLifecycle } from './workflow-rules.js';

const invalid = (problems) => new AppError('E_VALIDATION', problems.join(' '), { details: { errors: { lifecycle: problems } } });
const ROLE_LABEL = { manager: 'Gestionnaire', admin: 'Administrateur' };
const EMPTY = { statuses: [], transitions: [] };

const clean = (def) => ({
  stages: (def.stages ?? []).map((s) => ({ code: String(s.code ?? '').trim(), label: String(s.label ?? '').trim() })),
  statuses: (def.statuses ?? []).map((s) => ({
    code: String(s.code ?? '').trim(),
    label: String(s.label ?? '').trim(),
    stage: s.stage,
    ...(s.initial ? { initial: true } : {}),
    ...(s.final ? { final: true } : {}),
  })),
  transitions: (def.transitions ?? []).map((tr) => ({
    id: tr.id ?? `${tr.from}-${tr.to}`,
    from: tr.from,
    to: tr.to,
    roles: [...(tr.roles ?? [])],
    ...(tr.requireReason ? { requireReason: true } : {}),
    ...(tr.approval ? { approval: { roles: [...(tr.approval.roles ?? [])] } } : {}),
  })),
});

export function createWorkflowService({ repo, getProject, listProjects, notifications, auth, audit, now = Date.now }) {
  const actor = () => auth.state().user?.id ?? null;
  const role = () => auth.state().profile;
  const log = (action, objectType, objectId, extra = {}) => audit.record({ action, actorId: actor(), objectType, objectId, ...extra });
  const admin = () => auth.assertCan('settings.global.update');

  const lifecycles = async () => (await repo.snapshot()).lifecycles;
  const activeOf = (list) => list.find((l) => l.state === 'active') ?? null;
  const draftOf = (list) => list.find((l) => l.state === 'draft') ?? null;
  const approvals = async () => (await repo.snapshot()).approvals;

  async function check(def) {
    const problems = validateLifecycle(def);
    const used = new Map();
    for (const p of (await listProjects()).filter((x) => !x.deletedAt)) used.set(p.status, (used.get(p.status) ?? 0) + 1);
    const codes = new Set(def.statuses.map((s) => s.code));
    for (const [status, count] of used)
      if (!codes.has(status)) problems.push(`${count} projet(s) utilisent le statut « ${status} », absent de ce cycle de vie.`);
    return problems;
  }

  const api = {
    async getActive() {
      return activeOf(await lifecycles());
    },
    async getDraft() {
      return draftOf(await lifecycles());
    },
    /** Cycle de vie recommandé (10 statuts, 6 étapes) : sert de point de départ d'un brouillon. */
    async loadRecommended() {
      return defaultLifecycle();
    },

    async saveDraft(def) {
      admin();
      const next = clean(def);
      let saved;
      await repo.transact((draft, { stamp, actor: by }) => {
        captureInto(draft, { label: 'Cycle de vie (brouillon)', stamp, actor: by, now: now() });
        draft.lifecycles = draft.lifecycles.filter((l) => l.state !== 'draft');
        saved = {
          id: newId('lcy', { now: now() }),
          name: 'Cycle de vie des projets',
          state: 'draft',
          ...next,
          updatedAt: stamp,
          updatedBy: by,
        };
        draft.lifecycles.push(saved);
      });
      await log('settings.lifecycle.save', 'lifecycle', saved.id, {
        newValue: { statuses: next.statuses.length, transitions: next.transitions.length },
      });
      return saved;
    },

    /** Contrôle du brouillon (ou de `def`) : structure du graphe + compatibilité avec les projets existants. */
    async validate(def) {
      const target = def ? clean(def) : draftOf(await lifecycles());
      if (!target) throw new AppError('E_NOT_FOUND', 'Aucun brouillon de cycle de vie à valider.');
      return { problems: await check(target) };
    },

    async activate({ dryRun = false } = {}) {
      admin();
      const list = await lifecycles();
      const draft = draftOf(list);
      if (!draft) throw new AppError('E_NOT_FOUND', 'Aucun brouillon de cycle de vie à activer.');
      const problems = await check(draft);
      if (problems.length) throw invalid(problems);
      const current = activeOf(list);
      const preview = { lifecycle: diffLifecycles(current ?? EMPTY, draft), warnings: [] };
      if (dryRun) return { status: 'preview', preview };
      let version;
      await repo.transact((d, { stamp, actor: by }) => {
        captureInto(d, { label: 'Activation du cycle de vie', stamp, actor: by, now: now() });
        for (const l of d.lifecycles) if (l.state === 'active') l.state = 'archived';
        version = Math.max(0, ...d.lifecycles.map((l) => l.version ?? 0)) + 1;
        const target = d.lifecycles.find((l) => l.id === draft.id);
        Object.assign(target, { state: 'active', version, activatedAt: stamp, activatedBy: by });
      });
      await log('settings.lifecycle.activate', 'lifecycle', draft.id, {
        newValue: { version, statuses: draft.statuses.length, transitions: draft.transitions.length },
      });
      return { status: 'applied', preview };
    },

    /** Retour aux statuts libres. */
    async deactivate() {
      admin();
      await repo.transact((d, { stamp, actor: by }) => {
        captureInto(d, { label: 'Désactivation du cycle de vie', stamp, actor: by, now: now() });
        for (const l of d.lifecycles) if (l.state === 'active') l.state = 'archived';
      });
      await log('settings.lifecycle.activate', 'lifecycle', 'active', { newValue: { active: false } });
    },

    // ---- Transitions de statut (utilisées par le service de projets) ----

    /** Vérifie une transition AVANT l'écriture ; lève une erreur claire sinon. Retourne l'approbation consommable éventuelle. */
    async authorize(project, to, { reason } = {}) {
      const lc = activeOf(await lifecycles());
      if (!lc || project.status === to) return { free: true };
      const ev = evaluateTransition(lc, { from: project.status, to, role: role() });
      if (!ev.allowed) throw new AppError(ev.code, ev.message);
      if (ev.requiresReason && !String(reason ?? '').trim())
        throw new AppError('E_VALIDATION', `Un motif est obligatoire pour la transition « ${project.status} » → « ${to} ».`);
      if (ev.approval) {
        const granted = (await approvals()).find(
          (a) => a.projectId === project.id && a.from === project.status && a.to === to && a.state === 'approved',
        );
        if (!granted)
          throw new AppError(
            'E_APPROVAL_REQUIRED',
            `Cette transition exige l’approbation de : ${ev.approval.roles.map((r) => ROLE_LABEL[r]).join(', ')}. Demandez l’approbation depuis la fiche du projet.`,
            {
              details: { approvalRoles: ev.approval.roles },
            },
          );
        return { approvalId: granted.id, reason };
      }
      return { reason };
    },

    /** Après l'écriture du statut : consomme l'approbation, journalise la transition, notifie. */
    async complete(project, to, authorization = {}) {
      if (authorization.free) return;
      if (authorization.approvalId) {
        await repo.transact(
          (d) => {
            const a = d.approvals.find((x) => x.id === authorization.approvalId);
            if (a) a.state = 'consumed';
          },
          { permission: 'projects.update' },
        );
      }
      await log('project.transition', 'project', project.id, {
        projectId: project.id,
        oldValue: { status: project.status },
        newValue: { status: to, ...(authorization.approvalId ? { approvalId: authorization.approvalId } : {}) },
        ...(authorization.reason ? { reason: String(authorization.reason).trim() } : {}),
      });
      await notifications?.emit('project.transition', {
        projectId: project.id,
        message: `Le projet « ${project.name} » passe de « ${project.status} » à « ${to} ».`,
      });
    },

    // ---- Approbations par rôle ----

    async listApprovals({ state, projectId } = {}) {
      return (await approvals())
        .filter((a) => (!state || a.state === state) && (!projectId || a.projectId === projectId))
        .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));
    },

    async requestApproval(projectId, to, { reason } = {}) {
      const project = await getProject(projectId);
      auth.assertCan('projects.update', project);
      const lc = activeOf(await lifecycles());
      if (!lc) throw new AppError('E_VALIDATION', 'Aucun cycle de vie actif : les transitions sont libres.');
      const ev = evaluateTransition(lc, { from: project.status, to, role: role() });
      if (!ev.allowed) throw new AppError(ev.code, ev.message);
      if (!ev.approval) throw new AppError('E_VALIDATION', 'Aucune approbation n’est nécessaire pour cette transition.');
      const existing = await approvals();
      if (existing.some((a) => a.projectId === projectId && a.to === to && a.state === 'pending'))
        throw new AppError('E_VALIDATION', 'Une demande d’approbation est déjà en attente pour cette transition.');
      const request = {
        id: newId('apr', { now: now() }),
        projectId,
        from: project.status,
        to,
        roles: ev.approval.roles,
        state: 'pending',
        requestedBy: actor(),
        requestedAt: new Date(now()).toISOString(),
        ...(String(reason ?? '').trim() ? { reason: String(reason).trim() } : {}),
      };
      await repo.transact((d) => d.approvals.push(request), { permission: 'projects.update' });
      await log('approval.request', 'approval', request.id, {
        projectId,
        newValue: { from: request.from, to, roles: request.roles },
        ...(request.reason ? { reason: request.reason } : {}),
      });
      await notifications?.emit('approval.requested', {
        projectId,
        message: `Approbation demandée : « ${project.name} » → « ${to} ».`,
        requesterId: request.requestedBy,
        approverRoles: request.roles,
      });
      return request;
    },

    async decideApproval(id, { decision, comment } = {}) {
      auth.assertCan('projects.update');
      if (!['approved', 'rejected'].includes(decision)) throw new AppError('E_VALIDATION', 'Décision inconnue.');
      const request = (await approvals()).find((a) => a.id === id);
      if (!request) throw new AppError('E_NOT_FOUND', 'Demande d’approbation introuvable.');
      if (request.state !== 'pending') throw new AppError('E_VALIDATION', 'Cette demande a déjà été traitée.');
      if (!request.roles.includes(role()))
        throw new AppError(
          'E_FORBIDDEN',
          `Seuls les profils suivants peuvent décider : ${request.roles.map((r) => ROLE_LABEL[r]).join(', ')}.`,
        );
      if (request.requestedBy === actor()) throw new AppError('E_FORBIDDEN', 'Vous ne pouvez pas décider de votre propre demande.');
      const why = String(comment ?? '').trim();
      if (decision === 'rejected' && !why) throw new AppError('E_VALIDATION', 'Le motif du rejet est obligatoire.');
      const project = await getProject(request.projectId);
      if (decision === 'approved' && project.status !== request.from)
        throw new AppError('E_VALIDATION', 'Le statut du projet a changé depuis la demande : refaites une demande.');
      let decided;
      await repo.transact(
        (d, { stamp }) => {
          const a = d.approvals.find((x) => x.id === id);
          Object.assign(a, { state: decision, decidedBy: actor(), decidedAt: stamp, ...(why ? { comment: why } : {}) });
          decided = { ...a };
        },
        { permission: 'projects.update' },
      );
      await log('approval.decide', 'approval', id, {
        projectId: request.projectId,
        newValue: { decision },
        ...(why ? { reason: why } : {}),
      });
      await notifications?.emit('approval.decided', {
        projectId: request.projectId,
        message: `Votre demande « ${project.name} » → « ${request.to} » a été ${decision === 'approved' ? 'approuvée' : 'rejetée'}.`,
        requesterId: request.requestedBy,
      });
      return decided;
    },
  };
  return api;
}
