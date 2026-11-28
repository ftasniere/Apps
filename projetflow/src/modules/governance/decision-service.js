/** Registre des décisions : règles pures (le service orchestré est ajouté plus bas). */
import { newId } from '../../core/ids.js';
import { diffObjects } from '../../core/diff.js';
import { clone, lockedDecision, lockedProject, notFound, pick, strip, trimmed, validationError } from './common.js';
import { isIsoDate } from './risk-model.js';

export const DECISION_STATUSES = Object.freeze(
  [
    { code: 'pending', label: 'En attente' },
    { code: 'approved', label: 'Approuvée' },
    { code: 'rejected', label: 'Rejetée' },
    { code: 'deferred', label: 'Reportée' },
  ].map((s) => Object.freeze(s)),
);

/** Une décision approuvée ou rejetée est figée : seule une nouvelle version peut la remplacer. */
export const isLocked = (decision) => decision.status === 'approved' || decision.status === 'rejected';

export function validateDecision(decision, ctx = {}) {
  const errors = {};
  const known = (id) => !ctx.resourceIds || ctx.resourceIds.has(id);
  if (!String(decision.subject ?? '').trim()) errors.subject = 'Le sujet est obligatoire.';
  if (!DECISION_STATUSES.some((s) => s.code === decision.status)) errors.status = 'Statut inconnu.';
  const options = decision.options ?? [];
  options.forEach((o, i) => {
    if (!String(o.label ?? '').trim()) errors[`options.${i}.label`] = 'Libellé de l’option obligatoire.';
  });
  if (decision.status === 'approved' || decision.status === 'rejected') {
    if (!decision.decidedById) errors.decidedById = 'Le décideur est obligatoire.';
    else if (!known(decision.decidedById)) errors.decidedById = 'Décideur introuvable.';
    if (!decision.decidedAt) errors.decidedAt = 'La date de décision est obligatoire.';
    else if (!isIsoDate(decision.decidedAt.slice(0, 10))) errors.decidedAt = 'Date de décision invalide.';
    if (!String(decision.outcome ?? '').trim()) errors.outcome = 'La décision prise doit être renseignée.';
    if (decision.chosenOptionId && !options.some((o) => o.id === decision.chosenOptionId))
      errors.chosenOptionId = 'Option choisie inconnue.';
  }
  if (decision.status === 'deferred' && !isIsoDate(decision.deferredUntil))
    errors.deferredUntil = 'La nouvelle date d’examen est obligatoire.';
  return { valid: Object.keys(errors).length === 0, errors };
}

export function applyOutcome(decision, { outcome, text, decidedById, date, deferredUntil, chosenOptionId }) {
  const next = { ...decision, status: outcome };
  for (const [key, value] of Object.entries({ outcome: text, decidedById, decidedAt: date, deferredUntil, chosenOptionId })) {
    if (value !== undefined) next[key] = value;
  }
  return next;
}

const RESET = ['outcome', 'decidedById', 'decidedAt', 'chosenOptionId', 'supersededById', 'deferredUntil', 'createdAt', 'updatedAt'];

/** Nouvelle version d'une décision figée : contenu copié, résultat effacé, chaînage vers la précédente. */
export function nextVersion(previous, { id }) {
  const copy = structuredClone(previous);
  for (const key of RESET) delete copy[key];
  return {
    ...copy,
    id,
    version: (previous.version ?? 1) + 1,
    rootId: previous.rootId ?? previous.id,
    previousId: previous.id,
    status: 'pending',
  };
}

const DECISION_FIELDS = ['custom', 'subject', 'context', 'options', 'dueDate', 'sourceMeetingId', 'ownerId'];
const DECISION_OPTIONAL = ['context', 'dueDate', 'sourceMeetingId', 'ownerId'];

/**
 * Service du registre des décisions. Une décision approuvée ou rejetée est IMMUABLE (contrôle effectué dans la
 * transaction, sur la version la plus récente du fichier) : seule une nouvelle version, chaînée, peut la remplacer.
 */
export function createDecisionService({ repo, getProject, listResources, customFields, auth, audit, now = Date.now }) {
  const actorId = () => auth.state().user?.id ?? null;
  const log = (action, id, projectId, extra = {}) =>
    audit.record({ action, actorId: actorId(), objectType: 'decision', objectId: id, projectId, ...extra });
  const alive = (d) => !d.deletedAt;
  const ctx = async () => ({ resourceIds: new Set((await listResources()).map((r) => r.id)) });
  async function writable(projectId, permission = 'decisions.manage') {
    const project = await getProject(projectId);
    auth.assertCan(permission, project);
    if (project.status === 'archived') throw lockedProject();
    return project;
  }
  const withOptionIds = (options = []) => options.map((o) => ({ ...o, id: o.id ?? newId('opt', { now: now() }), label: trimmed(o.label) }));
  const finalize = (decision, context) => {
    const { valid, errors } = validateDecision(decision, context);
    if (!valid) throw validationError(errors, 'La décision');
    return strip(decision);
  };

  async function mutate(projectId, id, change, { permission } = {}) {
    const context = await ctx();
    let before;
    let after;
    await repo.transact(
      (draft, { stamp, actor }) => {
        const index = draft.decisions.findIndex((d) => d.id === id && d.projectId === projectId && alive(d));
        if (index === -1) throw notFound('Décision');
        before = clone(draft.decisions[index]);
        if (isLocked(before)) throw lockedDecision();
        const next = change(clone(before), stamp);
        next.updatedAt = stamp;
        next.updatedBy = actor;
        after = finalize(next, context);
        draft.decisions[index] = after;
      },
      { permission },
    );
    return { before, after };
  }

  return {
    async list(projectId, { status } = {}) {
      await getProject(projectId);
      const { decisions } = await repo.snapshot();
      return decisions
        .filter((d) => d.projectId === projectId && alive(d) && (!status || d.status === status))
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    },

    async get(projectId, id) {
      const found = (await this.list(projectId)).find((d) => d.id === id);
      if (!found) throw notFound('Décision');
      return found;
    },

    /** Versions successives d'une décision (la plus ancienne d'abord). */
    async history(projectId, id) {
      const all = await this.list(projectId);
      const current = all.find((d) => d.id === id);
      if (!current) throw notFound('Décision');
      return all.filter((d) => (d.rootId ?? d.id) === (current.rootId ?? current.id)).sort((a, b) => (a.version ?? 1) - (b.version ?? 1));
    },

    async create(projectId, input) {
      await writable(projectId);
      const context = await ctx();
      const base = pick(input, DECISION_FIELDS, DECISION_OPTIONAL);
      if (customFields) base.custom = await customFields.prepare('decision', base.custom, { entityValues: base });
      if (!base.custom || !Object.keys(base.custom).length) delete base.custom;
      let created;
      await repo.transact((draft, { stamp, actor }) => {
        const id = newId('dec', { now: now() });
        created = finalize(
          {
            ...base,
            options: withOptionIds(base.options),
            id,
            projectId,
            version: 1,
            rootId: id,
            status: 'pending',
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          },
          context,
        );
        draft.decisions.push(created);
      });
      await log('decision.create', created.id, projectId, { newValue: { subject: created.subject } });
      return created;
    },

    async update(projectId, id, patch) {
      await writable(projectId);
      const changes = pick(patch, DECISION_FIELDS, DECISION_OPTIONAL);
      if (customFields && changes.custom !== undefined) {
        const current = await this.get(projectId, id);
        changes.custom = await customFields.prepare('decision', changes.custom, {
          entityValues: { ...current, ...changes },
          previous: current.custom,
        });
      }
      const { before, after } = await mutate(projectId, id, (d) => {
        const next = { ...d, ...changes };
        if (next.options) next.options = withOptionIds(next.options);
        return next;
      });
      const diff = diffObjects(before, after);
      if (Object.keys(diff.newValue).length) await log('decision.update', id, projectId, diff);
      return after;
    },

    /** Enregistre l'issue (approuvée, rejetée ou reportée). Droit `decisions.decide`. */
    async decide(projectId, id, { outcome, text, decidedById, date, deferredUntil, chosenOptionId }) {
      await writable(projectId, 'decisions.decide');
      if (!['approved', 'rejected', 'deferred'].includes(outcome)) throw validationError({ outcome: 'Issue inconnue.' }, 'La décision');
      const { before, after } = await mutate(
        projectId,
        id,
        (d, stamp) =>
          applyOutcome(d, { outcome, text: trimmed(text), decidedById, date: date ?? stamp.slice(0, 10), deferredUntil, chosenOptionId }),
        { permission: 'decisions.decide' },
      );
      await log('decision.decide', id, projectId, {
        oldValue: { status: before.status },
        newValue: { status: after.status, outcome: after.outcome },
        reason: after.outcome,
      });
      return after;
    },

    /** Crée la version suivante d'une décision figée ; l'ancienne n'est modifiée que par le lien `supersededById`. */
    async newVersion(projectId, id) {
      await writable(projectId);
      const context = await ctx();
      let created;
      await repo.transact((draft, { stamp, actor }) => {
        const previous = draft.decisions.find((d) => d.id === id && d.projectId === projectId && alive(d));
        if (!previous) throw notFound('Décision');
        if (!isLocked(previous))
          throw validationError({ status: 'Seule une décision approuvée ou rejetée peut recevoir une nouvelle version.' }, 'La décision');
        if (previous.supersededById)
          throw validationError({ status: 'Cette décision a déjà été remplacée par une version plus récente.' }, 'La décision');
        created = finalize(
          {
            ...nextVersion(previous, { id: newId('dec', { now: now() }) }),
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          },
          context,
        );
        previous.supersededById = created.id;
        draft.decisions.push(created);
      });
      await log('decision.version', created.id, projectId, {
        oldValue: { id, version: created.version - 1 },
        newValue: { id: created.id, version: created.version },
      });
      return created;
    },

    async remove(projectId, id) {
      await writable(projectId);
      let removed;
      await repo.transact((draft, { stamp, actor }) => {
        const d = draft.decisions.find((x) => x.id === id && x.projectId === projectId && alive(x));
        if (!d) throw notFound('Décision');
        if (isLocked(d)) throw lockedDecision();
        Object.assign(d, { deletedAt: stamp, deletedBy: actor });
        removed = d;
      });
      await log('decision.delete', id, projectId, { oldValue: { subject: removed.subject } });
    },
  };
}
