/**
 * Registre des risques et opportunités : cotation (probabilité × impact), stratégie de réponse, plan d'actions.
 * Les actions sont intégrées à leur risque (responsable et échéance obligatoires). Un risque clos reste consultable.
 * Droits vérifiés ici (`risks.manage`, visibilité par projet) ; chaque modification est journalisée avec le projet.
 */
import { newId } from '../../core/ids.js';
import { diffObjects } from '../../core/diff.js';
import { clone, lockedProject, notFound, pick, strip, validationError } from './common.js';
import { criticality, levelOf, matrixCells } from './risk-matrix.js';
import { validateAction, validateRisk } from './risk-model.js';

const RISK_FIELDS = [
  'custom',
  'kind',
  'title',
  'description',
  'probability',
  'impact',
  'strategy',
  'response',
  'ownerId',
  'reviewDate',
  'residual',
  'category',
];
const RISK_OPTIONAL = ['description', 'strategy', 'response', 'ownerId', 'reviewDate', 'residual', 'category'];
const ACTION_FIELDS = ['title', 'ownerId', 'dueDate', 'status', 'note'];

export function createRiskService({ repo, getProject, listResources, settings, customFields, auth, audit, now = Date.now }) {
  const actorId = () => auth.state().user?.id ?? null;
  const log = (action, objectType, objectId, projectId, extra = {}) =>
    audit.record({ action, actorId: actorId(), objectType, objectId, projectId, ...extra });
  const alive = (r) => !r.deletedAt;

  async function context() {
    const [matrix, resources] = await Promise.all([settings.get(), listResources()]);
    return { matrix, resourceIds: new Set(resources.map((r) => r.id)) };
  }
  async function writable(projectId) {
    const project = await getProject(projectId); // « introuvable » si non visible
    auth.assertCan('risks.manage', project);
    if (project.status === 'archived') throw lockedProject();
    return project;
  }
  const decorate = (matrix) => (r) => ({ ...r, level: levelOf(matrix, r.criticality) });
  const finalize = (risk, ctx) => {
    risk.criticality = criticality(risk.probability, risk.impact);
    const { valid, errors } = validateRisk(risk, ctx);
    if (!valid) throw validationError(errors, 'Le risque');
    return strip(risk);
  };

  async function mutate(projectId, id, change) {
    const ctx = await context();
    let before;
    let after;
    await repo.transact((draft, { stamp, actor }) => {
      const index = draft.risks.findIndex((r) => r.id === id && r.projectId === projectId && alive(r));
      if (index === -1) throw notFound('Risque');
      before = clone(draft.risks[index]);
      const next = change(clone(before), stamp);
      next.updatedAt = stamp;
      next.updatedBy = actor;
      after = finalize(next, ctx);
      draft.risks[index] = after;
    });
    return { before, after };
  }

  return {
    async list(projectId, { includeClosed = true } = {}) {
      await getProject(projectId);
      const [{ risks }, matrix] = await Promise.all([repo.snapshot(), settings.get()]);
      return risks
        .filter((r) => r.projectId === projectId && alive(r) && (includeClosed || r.status !== 'closed'))
        .sort((a, b) => b.criticality - a.criticality || (a.id < b.id ? -1 : 1))
        .map(decorate(matrix));
    },

    async get(projectId, id) {
      const found = (await this.list(projectId)).find((r) => r.id === id);
      if (!found) throw notFound('Risque');
      return found;
    },

    /** Grille de la matrice avec, pour chaque cellule, les risques ouverts qui y sont placés. */
    async matrix(projectId) {
      const [risks, matrix] = await Promise.all([this.list(projectId, { includeClosed: false }), settings.get()]);
      return {
        matrix,
        cells: matrixCells(matrix).map((c) => ({
          ...c,
          risks: risks.filter((r) => r.probability === c.probability && r.impact === c.impact),
        })),
      };
    },

    async create(projectId, input) {
      await writable(projectId);
      const ctx = await context();
      const base = { kind: 'risk', ...pick(input, RISK_FIELDS, RISK_OPTIONAL) };
      if (customFields) base.custom = await customFields.prepare('risk', base.custom, { entityValues: base });
      if (!base.custom || !Object.keys(base.custom).length) delete base.custom;
      let created;
      await repo.transact((draft, { stamp, actor }) => {
        created = finalize(
          {
            ...base,
            id: newId('rsk', { now: now() }),
            projectId,
            status: 'open',
            actions: [],
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          },
          ctx,
        );
        draft.risks.push(created);
      });
      await log('risk.create', 'risk', created.id, projectId, {
        newValue: { title: created.title, kind: created.kind, criticality: created.criticality },
      });
      return created;
    },

    async update(projectId, id, patch) {
      await writable(projectId);
      const { before, after } = await mutate(projectId, id, (risk) => {
        if (risk.status === 'closed')
          throw validationError({ status: 'Un risque clos est consultable mais plus modifiable : rouvrez-le d’abord.' }, 'Le risque');
        return { ...risk, ...pick(patch, RISK_FIELDS, RISK_OPTIONAL) };
      });
      const diff = diffObjects(before, after);
      if (Object.keys(diff.newValue).length) await log('risk.update', 'risk', id, projectId, diff);
      return after;
    },

    /** Passage « en traitement » / « survenu » (sans clôture). */
    async setStatus(projectId, id, status) {
      await writable(projectId);
      const { before, after } = await mutate(projectId, id, (risk) => {
        if (risk.status === 'closed') throw validationError({ status: 'Risque clos : rouvrez-le d’abord.' }, 'Le risque');
        return { ...risk, status };
      });
      await log('risk.update', 'risk', id, projectId, { oldValue: { status: before.status }, newValue: { status: after.status } });
      return after;
    },

    async close(projectId, id, reason) {
      await writable(projectId);
      const { after } = await mutate(projectId, id, (risk, stamp) => ({
        ...risk,
        status: 'closed',
        closureReason: String(reason ?? '').trim(),
        closedAt: stamp,
      }));
      await log('risk.close', 'risk', id, projectId, { reason: after.closureReason });
      return after;
    },

    async reopen(projectId, id, reason) {
      await writable(projectId);
      const why = String(reason ?? '').trim();
      if (!why) throw validationError({ reason: 'Le motif de réouverture est obligatoire.' }, 'Le risque');
      const { after } = await mutate(projectId, id, (risk) => {
        const { closureReason: _c, closedAt: _a, ...rest } = risk;
        return { ...rest, status: 'open' };
      });
      await log('risk.reopen', 'risk', id, projectId, { reason: why });
      return after;
    },

    async remove(projectId, id) {
      await writable(projectId);
      let removed;
      await repo.transact((draft, { stamp, actor }) => {
        const risk = draft.risks.find((r) => r.id === id && r.projectId === projectId && alive(r));
        if (!risk) throw notFound('Risque');
        Object.assign(risk, { deletedAt: stamp, deletedBy: actor });
        removed = risk;
      });
      await log('risk.delete', 'risk', id, projectId, { oldValue: { title: removed.title } });
    },

    /** Toutes les actions des risques d'un projet (aplaties), avec leur risque. */
    async listActions(projectId) {
      const risks = await this.list(projectId);
      return risks.flatMap((r) =>
        (r.actions ?? []).map((a) => ({ ...a, riskId: r.id, riskTitle: r.title, riskClosed: r.status === 'closed' })),
      );
    },

    async addAction(projectId, riskId, input) {
      await writable(projectId);
      const ctx = await context();
      const action = strip({ status: 'todo', ...pick(input, ACTION_FIELDS, ['note']), id: newId('act', { now: now() }) });
      const { valid, errors } = validateAction(action, ctx);
      if (!valid) throw validationError(errors, 'L’action');
      await mutate(projectId, riskId, (risk) => ({ ...risk, actions: [...(risk.actions ?? []), action] }));
      await log('riskaction.create', 'riskaction', action.id, projectId, {
        newValue: { riskId, title: action.title, ownerId: action.ownerId, dueDate: action.dueDate },
      });
      return action;
    },

    async updateAction(projectId, riskId, actionId, patch) {
      await writable(projectId);
      const ctx = await context();
      let diff;
      let updated;
      await mutate(projectId, riskId, (risk) => {
        const index = (risk.actions ?? []).findIndex((a) => a.id === actionId);
        if (index === -1) throw notFound('Action');
        const previous = risk.actions[index];
        const next = strip({ ...previous, ...pick(patch, ACTION_FIELDS, ['note']) });
        const { valid, errors } = validateAction(next, ctx);
        if (!valid) throw validationError(errors, 'L’action');
        diff = diffObjects(previous, next);
        updated = next;
        return { ...risk, actions: risk.actions.map((a, i) => (i === index ? next : a)) };
      });
      if (Object.keys(diff.newValue).length) await log('riskaction.update', 'riskaction', actionId, projectId, { ...diff });
      return updated;
    },
  };
}
