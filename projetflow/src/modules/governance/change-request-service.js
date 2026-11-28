/** Demandes de changement : analyse d'impact et cycle de vie (règles pures). */
import { newId } from '../../core/ids.js';
import { diffObjects } from '../../core/diff.js';
import { clone, lockedProject, notFound, pick, strip, trimmed, validationError } from './common.js';
import { applyOutcome, validateDecision } from './decision-service.js';
import { isIsoDate } from './risk-model.js';

export const CHANGE_STATUSES = Object.freeze(
  [
    { code: 'draft', label: 'Brouillon' },
    { code: 'submitted', label: 'Soumise' },
    { code: 'evaluated', label: 'Évaluée' },
    { code: 'approved', label: 'Approuvée' },
    { code: 'rejected', label: 'Rejetée' },
    { code: 'deferred', label: 'Reportée' },
    { code: 'cancelled', label: 'Annulée' },
  ].map((s) => Object.freeze(s)),
);
export const IMPACT_LEVELS = Object.freeze(['none', 'low', 'medium', 'high']);
export const DIMENSIONS = Object.freeze(
  [
    { code: 'scope', label: 'Périmètre' },
    { code: 'schedule', label: 'Planning' },
    { code: 'budget', label: 'Budget' },
    { code: 'risks', label: 'Risques' },
    { code: 'quality', label: 'Qualité' },
  ].map((d) => Object.freeze(d)),
);

const dimensionComplete = (d) => !!d && IMPACT_LEVELS.includes(d.level) && (d.level === 'none' || !!String(d.description ?? '').trim());
export const isEvaluationComplete = (evaluation) => !!evaluation && DIMENSIONS.every((d) => dimensionComplete(evaluation[d.code]));

/** Une demande ne peut être décidée qu'après une analyse d'impact complète. */
export const canDecide = (change) =>
  (change.status === 'evaluated' || change.status === 'deferred') && isEvaluationComplete(change.evaluation);

const DECIDABLE = ['evaluated', 'approved', 'rejected', 'deferred', 'cancelled'];
const TRANSITIONS = { draft: ['submitted', 'cancelled'], submitted: ['evaluated', 'cancelled'], evaluated: DECIDABLE, deferred: DECIDABLE };
export const nextStatuses = (status) => [...(TRANSITIONS[status] ?? [])];

const NEEDS_EVALUATION = new Set(['evaluated', 'approved', 'rejected', 'deferred']);

export function validateChangeRequest(change, ctx = {}) {
  const errors = {};
  if (!String(change.title ?? '').trim()) errors.title = 'Le titre est obligatoire.';
  if (!CHANGE_STATUSES.some((s) => s.code === change.status)) errors.status = 'Statut inconnu.';
  if (change.requestedById && ctx.resourceIds && !ctx.resourceIds.has(change.requestedById))
    errors.requestedById = 'Demandeur introuvable.';
  const ev = change.evaluation ?? {};
  for (const { code } of DIMENSIONS) {
    const d = ev[code];
    if (!d) continue;
    if (!IMPACT_LEVELS.includes(d.level)) errors[`evaluation.${code}.level`] = 'Niveau d’impact inconnu.';
    if (d.days !== undefined && !Number.isInteger(d.days)) errors[`evaluation.${code}.days`] = 'Nombre de jours entier attendu.';
    if (d.amountMinor !== undefined && !Number.isInteger(d.amountMinor)) errors[`evaluation.${code}.amountMinor`] = 'Montant invalide.';
    if (d.currency !== undefined && !new RegExp('^[A-Z]{3}$').test(d.currency))
      errors[`evaluation.${code}.currency`] = 'Devise invalide (code à 3 lettres).';
  }
  if (NEEDS_EVALUATION.has(change.status) && !isEvaluationComplete(change.evaluation))
    errors.evaluation = 'L’analyse d’impact doit être complète (cinq dimensions).';
  if (change.decisionDate && !isIsoDate(change.decisionDate)) errors.decisionDate = 'Date invalide.';
  return { valid: Object.keys(errors).length === 0, errors };
}

export function impactSummary(evaluation) {
  const rank = (level) => IMPACT_LEVELS.indexOf(level);
  let level = 'none';
  for (const { code } of DIMENSIONS) {
    const l = evaluation?.[code]?.level;
    if (rank(l) > rank(level)) level = l;
  }
  return {
    level,
    days: evaluation?.schedule?.days ?? 0,
    amountMinor: evaluation?.budget?.amountMinor ?? 0,
    currency: evaluation?.budget?.currency,
  };
}

const CHANGE_FIELDS = ['title', 'description', 'reason', 'requestedById', 'evaluation'];
const CHANGE_OPTIONAL = ['description', 'reason', 'requestedById', 'evaluation'];
const FINAL = new Set(['approved', 'rejected', 'cancelled']);

/** Évaluation nettoyée : seules les dimensions connues, textes rognés. */
const cleanEvaluation = (evaluation) =>
  evaluation === undefined
    ? undefined
    : Object.fromEntries(
        DIMENSIONS.filter((d) => evaluation[d.code]).map((d) => {
          const { description, ...rest } = evaluation[d.code];
          return [d.code, { ...rest, ...(description === undefined ? {} : { description: trimmed(description) }) }];
        }),
      );

/**
 * Service des demandes de changement : brouillon → soumise → évaluée → décision. Une demande doit être évaluée
 * (cinq dimensions) avant toute décision ; la décision crée la décision liée dans la MÊME écriture.
 * Une demande approuvée documente seulement l'impact : aucune modification automatique du projet.
 */
export function createChangeRequestService({ repo, getProject, listResources, auth, audit, now = Date.now }) {
  const actorId = () => auth.state().user?.id ?? null;
  const log = (action, id, projectId, extra = {}) =>
    audit.record({ action, actorId: actorId(), objectType: 'changeRequest', objectId: id, projectId, ...extra });
  const alive = (c) => !c.deletedAt;
  const ctx = async () => ({ resourceIds: new Set((await listResources()).map((r) => r.id)) });
  async function writable(projectId, permission = 'decisions.manage') {
    const project = await getProject(projectId);
    auth.assertCan(permission, project);
    if (project.status === 'archived') throw lockedProject();
    return project;
  }
  const finalize = (change, context) => {
    const { valid, errors } = validateChangeRequest(change, context);
    if (!valid) throw validationError(errors, 'La demande');
    return strip(change);
  };

  async function mutate(projectId, id, change, { permission, expect } = {}) {
    const context = await ctx();
    let before;
    let after;
    await repo.transact(
      (draft, { stamp, actor }) => {
        const index = draft.changeRequests.findIndex((c) => c.id === id && c.projectId === projectId && alive(c));
        if (index === -1) throw notFound('Demande de changement');
        before = clone(draft.changeRequests[index]);
        if (FINAL.has(before.status))
          throw validationError({ status: 'Cette demande est clôturée : elle n’est plus modifiable.' }, 'La demande');
        if (expect && !expect.includes(before.status))
          throw validationError({ status: `Action impossible depuis le statut « ${before.status} ».` }, 'La demande');
        const next = change(clone(before), { stamp, actor, draft });
        next.updatedAt = stamp;
        next.updatedBy = actor;
        if (next.status !== before.status) next.statusChangedAt = stamp;
        after = finalize(next, context);
        draft.changeRequests[index] = after;
      },
      { permission },
    );
    return { before, after };
  }

  return {
    async list(projectId) {
      await getProject(projectId);
      const { changeRequests } = await repo.snapshot();
      return changeRequests.filter((c) => c.projectId === projectId && alive(c)).sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));
    },

    async get(projectId, id) {
      const found = (await this.list(projectId)).find((c) => c.id === id);
      if (!found) throw notFound('Demande de changement');
      return found;
    },

    async create(projectId, input) {
      await writable(projectId);
      const context = await ctx();
      const base = pick(input, CHANGE_FIELDS, CHANGE_OPTIONAL);
      if (base.evaluation) base.evaluation = cleanEvaluation(base.evaluation);
      let created;
      await repo.transact((draft, { stamp, actor }) => {
        created = finalize(
          {
            ...base,
            id: newId('chg', { now: now() }),
            projectId,
            status: 'draft',
            requestedAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          },
          context,
        );
        draft.changeRequests.push(created);
      });
      await log('change.create', created.id, projectId, { newValue: { title: created.title } });
      return created;
    },

    async update(projectId, id, patch) {
      await writable(projectId);
      const { before, after } = await mutate(projectId, id, (c) => {
        const next = { ...c, ...pick(patch, CHANGE_FIELDS, CHANGE_OPTIONAL) };
        if (next.evaluation) next.evaluation = cleanEvaluation(next.evaluation);
        return next;
      });
      const diff = diffObjects(before, after);
      if (Object.keys(diff.newValue).length) await log('change.update', id, projectId, diff);
      return after;
    },

    async submit(projectId, id) {
      await writable(projectId);
      const { after } = await mutate(projectId, id, (c) => ({ ...c, status: 'submitted', submittedAt: new Date(now()).toISOString() }), {
        expect: ['draft'],
      });
      await log('change.submit', id, projectId, { newValue: { status: after.status } });
      return after;
    },

    /** Enregistre l'analyse d'impact (périmètre, planning, budget, risques, qualité) : la demande passe à « évaluée ». */
    async evaluate(projectId, id, evaluation) {
      await writable(projectId);
      const cleaned = cleanEvaluation(evaluation);
      const { before, after } = await mutate(projectId, id, (c) => ({ ...c, evaluation: cleaned, status: 'evaluated' }), {
        expect: ['submitted', 'evaluated', 'deferred'],
      });
      await log('change.evaluate', id, projectId, {
        oldValue: { status: before.status, impact: impactSummary(before.evaluation).level },
        newValue: { status: after.status, impact: impactSummary(after.evaluation).level },
      });
      return after;
    },

    /** Décision (droit `decisions.decide`) : refusée tant que l'analyse d'impact n'est pas complète. */
    async decide(projectId, id, { outcome, text, decidedById, deferredUntil }) {
      await writable(projectId, 'decisions.decide');
      if (!['approved', 'rejected', 'deferred'].includes(outcome)) throw validationError({ outcome: 'Issue inconnue.' }, 'La demande');
      const context = await ctx();
      let linked;
      const { before, after } = await mutate(
        projectId,
        id,
        (c, { stamp, actor, draft }) => {
          if (!canDecide(c))
            throw validationError(
              { evaluation: 'La demande doit être évaluée (analyse d’impact complète) avant toute décision.' },
              'La demande',
            );
          const decisionId = newId('dec', { now: now() });
          const decision = applyOutcome(
            {
              id: decisionId,
              projectId,
              version: 1,
              rootId: decisionId,
              subject: `Demande de changement : ${c.title}`,
              changeRequestId: c.id,
              status: 'pending',
              createdAt: stamp,
              createdBy: actor,
              updatedAt: stamp,
              updatedBy: actor,
            },
            { outcome, text: trimmed(text), decidedById, date: stamp.slice(0, 10), deferredUntil },
          );
          const check = validateDecision(decision, context);
          if (!check.valid) throw validationError(check.errors, 'La décision');
          draft.decisions.push(strip(decision));
          linked = decision;
          return { ...c, status: outcome, decisionId, decisionDate: stamp.slice(0, 10) };
        },
        { permission: 'decisions.decide', expect: ['evaluated', 'deferred'] },
      );
      await log('change.decide', id, projectId, {
        oldValue: { status: before.status },
        newValue: { status: after.status, decisionId: linked.id },
        reason: trimmed(text),
      });
      return { change: after, decision: linked };
    },

    async cancel(projectId, id, reason) {
      await writable(projectId);
      const why = trimmed(reason);
      if (!why) throw validationError({ reason: 'Le motif d’annulation est obligatoire.' }, 'La demande');
      const { after } = await mutate(projectId, id, (c) => ({ ...c, status: 'cancelled', cancelReason: why }));
      await log('change.cancel', id, projectId, { newValue: { status: after.status }, reason: why });
      return after;
    },
  };
}
