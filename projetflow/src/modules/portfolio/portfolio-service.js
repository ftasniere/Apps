/**
 * Service du portefeuille : portefeuilles, programmes, initiatives, référentiels, rattachement des projets, priorisation,
 * vues enregistrées, situations figées et consolidation. Les agrégats sont CALCULÉS à partir des projets visibles du profil
 * (aucune donnée projet n'est copiée) ; un rattachement est un enregistrement séparé (portfolio.json › portfolioEntries).
 * Droits vérifiés ici ; chaque modification est journalisée.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { diffObjects } from '../../core/diff.js';
import { snapshotOf, compareSnapshots } from '../reports/report-service.js';
import { computePortfolioKpis } from './portfolio-kpis.js';
import { applyFilters, buildRows, groupRows } from './portfolio-filters.js';
import { DEFAULT_WEIGHTS, rankProjects, validateWeights } from './priorization-service.js';
import {
  validateCriteria,
  validateDirection,
  validateEntry,
  validateInitiative,
  validateObjective,
  validatePortfolio,
  validateProgram,
  validateView,
} from './portfolio-rules.js';
import { criticalThreshold } from '../governance/risk-matrix.js';

const invalid = (errors, subject = 'L’élément') =>
  new AppError('E_VALIDATION', `${subject} contient des erreurs : ${Object.values(errors).join(' ')}`, { details: { errors } });
const notFound = (what) => new AppError('E_NOT_FOUND', `${what} introuvable.`);
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));
const MAX_SNAPSHOTS = 60;
const SCORING_ID = 'scoring';
const ADMIN = 'settings.global.update';

export function createPortfolioService({ repo, listProjects, loadScope, getProject, listResources, auth, audit, now = Date.now }) {
  const actor = () => auth.state().user?.id ?? null;
  const log = (action, objectType, objectId, extra = {}) => audit.record({ action, actorId: actor(), objectType, objectId, ...extra });
  const stamp = () => new Date(now()).toISOString();
  const data = () => repo.snapshot();
  const context = async () => {
    const d = await data();
    return { ...d, objectives: d.strategicObjectives, resourceIds: new Set((await listResources()).map((r) => r.id)) };
  };
  const manage = (permission = 'portfolio.manage') => auth.assertCan(permission);

  /** Ajoute / met à jour / retire un enregistrement d'une collection ; retourne { status, result }. */
  const write = (mutator, permission = 'portfolio.manage') => repo.transact((draft) => mutator(draft), { permission });
  const patchOne = (collection, id, patch, what) =>
    write((d) => {
      const item = d[collection].find((x) => x.id === id);
      if (!item) throw notFound(what);
      const before = structuredClone(item);
      Object.assign(item, strip(patch), { updatedAt: stamp(), updatedBy: actor() });
      for (const key of Object.keys(patch)) if (patch[key] === undefined || patch[key] === '') delete item[key];
      return { before, after: structuredClone(item) };
    });

  // ---- Analyse (consolidation à partir des projets visibles) ----
  async function analysis(criteria = {}) {
    const errors = validateCriteria(criteria);
    if (Object.keys(errors).length) throw invalid(errors, 'Les filtres');
    const s = await loadScope();
    const d = s.data;
    const all = buildRows({
      projects: s.projects,
      entries: d.portfolioEntries,
      portfolios: d.portfolios,
      programs: d.programs,
      directions: d.directions,
      objectives: d.strategicObjectives,
      risks: s.risks,
      matrix: s.matrix,
    });
    const wantsArchived = (criteria.statuses ?? []).includes('archived');
    const rows = applyFilters(
      all.filter((r) => wantsArchived || r.project.status !== 'archived'),
      criteria,
    );
    const kpisOf = (list) => {
      const ids = new Set(list.map((r) => r.project.id));
      const within = (x) => ids.has(x.projectId);
      return computePortfolioKpis({
        projects: list.map((r) => r.project),
        tasks: s.tasks.filter(within),
        milestones: s.milestones.filter(within),
        risks: s.risks.filter(within),
        decisions: s.decisions.filter(within),
        entries: d.portfolioEntries,
        objectives: d.strategicObjectives,
        doneStatuses: s.doneStatuses,
        today: s.today,
        riskThreshold: criticalThreshold(s.matrix),
        capacityDays: s.capacityDays,
      });
    };
    const resourceNames = new Map(s.resources.map((r) => [r.id, r.displayName]));
    return { scope: s, rows, kpis: kpisOf(rows), kpisOf, resourceNames };
  }

  /** Libellé du périmètre filtré (portefeuille / programme / direction). */
  const describeScope = async (criteria = {}) => {
    const d = await data();
    const name = (list, id) => list.find((x) => x.id === id)?.name ?? list.find((x) => x.id === id)?.label;
    return [
      criteria.portfolioId && name(d.portfolios, criteria.portfolioId),
      criteria.programId && name(d.programs, criteria.programId),
      criteria.directionId && name(d.directions, criteria.directionId),
    ]
      .filter(Boolean)
      .join(' / ');
  };

  const api = {
    analysis,
    describeScope,

    // ---- Portefeuilles ----
    async listPortfolios({ includeArchived = false } = {}) {
      const [d, projects] = await Promise.all([data(), listProjects()]);
      const visible = new Set(projects.filter((p) => !p.deletedAt).map((p) => p.id));
      return d.portfolios
        .filter((p) => includeArchived || p.status !== 'archived')
        .map((p) => ({ ...p, projectCount: d.portfolioEntries.filter((e) => e.portfolioId === p.id && visible.has(e.projectId)).length }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },

    async createPortfolioWithStatus(input) {
      manage();
      const record = strip({
        name: String(input.name ?? '').trim(),
        description: input.description?.trim?.(),
        ownerId: input.ownerId,
        year: input.year,
        status: 'active',
      });
      const errors = validatePortfolio(record, await context());
      if (Object.keys(errors).length) throw invalid(errors, 'Le portefeuille');
      const entity = { ...record, id: newId('pfl', { now: now() }), createdAt: stamp(), createdBy: actor() };
      const { status } = await write((d) => d.portfolios.push(entity));
      await log('portfolio.create', 'portfolio', entity.id, {
        newValue: { name: entity.name, ownerId: entity.ownerId, year: entity.year },
      });
      return { portfolio: entity, status };
    },
    async createPortfolio(input) {
      return (await api.createPortfolioWithStatus(input)).portfolio;
    },

    async updatePortfolio(id, patch) {
      manage();
      const current = (await data()).portfolios.find((p) => p.id === id);
      if (!current) throw notFound('Portefeuille');
      const next = {
        ...current,
        ...strip(
          Object.fromEntries(
            ['name', 'description', 'ownerId', 'year']
              .filter((k) => k in patch)
              .map((k) => [k, typeof patch[k] === 'string' ? patch[k].trim() : patch[k]]),
          ),
        ),
      };
      const errors = validatePortfolio(next, await context());
      if (Object.keys(errors).length) throw invalid(errors, 'Le portefeuille');
      const { result } = await patchOne(
        'portfolios',
        id,
        { name: next.name, description: next.description, ownerId: next.ownerId, year: next.year },
        'Portefeuille',
      );
      const diff = diffObjects(result.before, result.after);
      if (Object.keys(diff.newValue).length) await log('portfolio.update', 'portfolio', id, diff);
      return result.after;
    },

    async archivePortfolio(id) {
      manage();
      await patchOne('portfolios', id, { status: 'archived' }, 'Portefeuille');
      await log('portfolio.archive', 'portfolio', id, { newValue: { status: 'archived' } });
    },

    // ---- Programmes et initiatives ----
    async listPrograms(portfolioId) {
      return (await data()).programs
        .filter((p) => !portfolioId || p.portfolioId === portfolioId)
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    async createProgram(input) {
      manage();
      const record = strip({ name: String(input.name ?? '').trim(), portfolioId: input.portfolioId, ownerId: input.ownerId });
      const errors = validateProgram(record, await context());
      if (Object.keys(errors).length) throw invalid(errors, 'Le programme');
      const entity = { ...record, id: newId('prg', { now: now() }), createdAt: stamp(), createdBy: actor() };
      await write((d) => d.programs.push(entity));
      await log('program.create', 'program', entity.id, { newValue: { name: entity.name, portfolioId: entity.portfolioId } });
      return entity;
    },
    async updateProgram(id, patch) {
      manage();
      const current = (await data()).programs.find((p) => p.id === id);
      if (!current) throw notFound('Programme');
      const next = { ...current, ...strip({ name: patch.name?.trim?.(), ownerId: patch.ownerId }) };
      const errors = validateProgram(next, await context());
      if (Object.keys(errors).length) throw invalid(errors, 'Le programme');
      const { result } = await patchOne('programs', id, { name: next.name, ownerId: next.ownerId }, 'Programme');
      await log('program.update', 'program', id, diffObjects(result.before, result.after));
      return result.after;
    },
    async removeProgram(id) {
      manage();
      const d = await data();
      if (!d.programs.some((p) => p.id === id)) throw notFound('Programme');
      const used = d.portfolioEntries.filter((e) => e.programId === id).length + d.initiatives.filter((i) => i.programId === id).length;
      if (used) throw invalid({ usage: `Programme utilisé par ${used} élément(s) : détachez-les d’abord.` }, 'Le programme');
      await write((draft) => (draft.programs = draft.programs.filter((p) => p.id !== id)));
      await log('program.remove', 'program', id);
    },
    async listInitiatives(programId) {
      return (await data()).initiatives
        .filter((i) => !programId || i.programId === programId)
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    async createInitiative(input) {
      manage();
      const record = strip({ name: String(input.name ?? '').trim(), programId: input.programId, description: input.description?.trim?.() });
      const errors = validateInitiative(record, await context());
      if (Object.keys(errors).length) throw invalid(errors, 'L’initiative');
      const entity = { ...record, id: newId('ini', { now: now() }), createdAt: stamp(), createdBy: actor() };
      await write((d) => d.initiatives.push(entity));
      await log('initiative.create', 'initiative', entity.id, { newValue: { name: entity.name, programId: entity.programId } });
      return entity;
    },
    async removeInitiative(id) {
      manage();
      const d = await data();
      if (!d.initiatives.some((i) => i.id === id)) throw notFound('Initiative');
      const used = d.portfolioEntries.filter((e) => e.initiativeId === id).length;
      if (used) throw invalid({ usage: `Initiative utilisée par ${used} projet(s) : détachez-les d’abord.` }, 'L’initiative');
      await write((draft) => (draft.initiatives = draft.initiatives.filter((i) => i.id !== id)));
      await log('initiative.remove', 'initiative', id);
    },

    // ---- Référentiels (Administrateur) ----
    async listDirections({ includeArchived = false } = {}) {
      return (await data()).directions
        .filter((x) => includeArchived || x.active !== false)
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    async createDirection(input) {
      manage(ADMIN);
      const record = { name: String(input.name ?? '').trim() };
      const errors = validateDirection(record);
      if (Object.keys(errors).length) throw invalid(errors, 'La direction');
      const entity = { ...record, id: newId('dir', { now: now() }), active: true };
      await write((d) => d.directions.push(entity), ADMIN);
      await log('direction.create', 'direction', entity.id, { newValue: record });
      return entity;
    },
    async updateDirection(id, patch) {
      manage(ADMIN);
      const errors = validateDirection({ name: String(patch.name ?? '').trim() });
      if (Object.keys(errors).length) throw invalid(errors, 'La direction');
      const { result } = await write((d) => {
        const item = d.directions.find((x) => x.id === id);
        if (!item) throw notFound('Direction');
        const before = { ...item };
        item.name = String(patch.name).trim();
        return { before, after: { ...item } };
      }, ADMIN);
      await log('direction.update', 'direction', id, diffObjects(result.before, result.after));
    },
    async archiveDirection(id) {
      manage(ADMIN);
      await write((d) => {
        const item = d.directions.find((x) => x.id === id);
        if (!item) throw notFound('Direction');
        item.active = false;
      }, ADMIN);
      await log('direction.archive', 'direction', id);
    },
    async listObjectives({ includeArchived = false } = {}) {
      return (await data()).strategicObjectives
        .filter((x) => includeArchived || x.active !== false)
        .sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label, 'fr'));
    },
    async createObjective(input) {
      manage(ADMIN);
      const record = { label: String(input.label ?? '').trim(), weight: input.weight };
      const errors = validateObjective(record);
      if (Object.keys(errors).length) throw invalid(errors, 'L’objectif');
      const entity = { ...record, id: newId('obj', { now: now() }), active: true };
      await write((d) => d.strategicObjectives.push(entity), ADMIN);
      await log('objective.create', 'objective', entity.id, { newValue: record });
      return entity;
    },
    async updateObjective(id, patch) {
      manage(ADMIN);
      const current = (await data()).strategicObjectives.find((x) => x.id === id);
      if (!current) throw notFound('Objectif');
      const next = {
        label: patch.label === undefined ? current.label : String(patch.label).trim(),
        weight: patch.weight ?? current.weight,
      };
      const errors = validateObjective(next);
      if (Object.keys(errors).length) throw invalid(errors, 'L’objectif');
      await write(
        (d) =>
          Object.assign(
            d.strategicObjectives.find((x) => x.id === id),
            next,
          ),
        ADMIN,
      );
      await log('objective.update', 'objective', id, diffObjects(current, { ...current, ...next }));
    },
    async archiveObjective(id) {
      manage(ADMIN);
      await write((d) => {
        const item = d.strategicObjectives.find((x) => x.id === id);
        if (!item) throw notFound('Objectif');
        item.active = false;
      }, ADMIN);
      await log('objective.archive', 'objective', id);
    },

    // ---- Rattachement des projets (un seul par projet) ----
    async link(projectId, input) {
      const project = await getProject(projectId);
      auth.assertCan('portfolio.manage', project);
      if (project.status === 'archived') throw new AppError('E_LOCKED', 'Un projet archivé ne peut plus être rattaché.');
      const d = await context();
      const previous = d.portfolioEntries.find((e) => e.projectId === projectId);
      const entry = {
        ...(previous ?? {}),
        ...strip({
          id: `ent_${projectId}`,
          projectId,
          portfolioId: input.portfolioId,
          programId: input.programId,
          initiativeId: input.initiativeId,
          directionId: input.directionId,
        }),
        objectiveIds: input.objectiveIds ?? previous?.objectiveIds ?? [],
        scores: input.scores ?? previous?.scores ?? {},
      };
      for (const key of ['programId', 'initiativeId', 'directionId']) if (!input[key]) delete entry[key];
      const errors = validateEntry(entry, d);
      if (Object.keys(errors).length) throw invalid(errors, 'Le rattachement');
      await write((draft) => {
        const i = draft.portfolioEntries.findIndex((e) => e.projectId === projectId);
        if (i === -1) draft.portfolioEntries.push(entry);
        else draft.portfolioEntries[i] = entry;
      });
      const brief = ({ portfolioId, programId, initiativeId, directionId, objectiveIds }) => ({
        portfolioId,
        programId,
        initiativeId,
        directionId,
        objectiveIds,
      });
      await log('portfolio.link', 'project', projectId, {
        projectId,
        ...(previous ? { oldValue: brief(previous) } : {}),
        newValue: brief(entry),
      });
      return entry;
    },
    async unlink(projectId) {
      const project = await getProject(projectId);
      auth.assertCan('portfolio.manage', project);
      const previous = (await data()).portfolioEntries.find((e) => e.projectId === projectId);
      if (!previous) return;
      await write((d) => (d.portfolioEntries = d.portfolioEntries.filter((e) => e.projectId !== projectId)));
      await log('portfolio.unlink', 'project', projectId, { projectId, oldValue: { portfolioId: previous.portfolioId } });
    },
    async setScores(projectId, scores) {
      const project = await getProject(projectId);
      auth.assertCan('portfolio.manage', project);
      const d = await context();
      const previous = d.portfolioEntries.find((e) => e.projectId === projectId);
      if (!previous) throw invalid({ link: 'Rattachez d’abord le projet à un portefeuille.' }, 'Les scores');
      const next = { ...previous, scores: { ...previous.scores, ...scores } };
      const errors = validateEntry(next, d);
      if (Object.keys(errors).length) throw invalid(errors, 'Les scores');
      await write((draft) => (draft.portfolioEntries.find((e) => e.projectId === projectId).scores = next.scores));
      await log('portfolio.score', 'project', projectId, { projectId, oldValue: previous.scores, newValue: next.scores });
      return next;
    },

    // ---- Priorisation ----
    async getScoring() {
      const stored = (await data()).scoring.find((s) => s.id === SCORING_ID);
      if (!stored) return { ...DEFAULT_WEIGHTS };
      const { id: _id, updatedAt: _a, updatedBy: _b, ...weights } = stored;
      return weights;
    },
    async saveScoring(weights) {
      manage();
      const errors = validateWeights(weights);
      if (Object.keys(errors).length) throw invalid(errors, 'Les poids');
      const before = await api.getScoring();
      await write((d) => {
        const record = { id: SCORING_ID, ...weights, updatedAt: stamp(), updatedBy: actor() };
        const i = d.scoring.findIndex((s) => s.id === SCORING_ID);
        if (i === -1) d.scoring.push(record);
        else d.scoring[i] = record;
      });
      await log('scoring.update', 'scoring', SCORING_ID, diffObjects(before, weights));
    },
    async ranking(criteria = {}) {
      const { scope, rows } = await analysis(criteria);
      const projects = rows.map((r) => r.project).filter((p) => p.status !== 'archived');
      return rankProjects({
        projects,
        entries: scope.data.portfolioEntries,
        risks: scope.risks,
        matrix: scope.matrix,
        weights: await api.getScoring(),
      });
    },

    // ---- Consolidation ----
    async overview(criteria = {}) {
      const { rows, kpis, resourceNames } = await analysis(criteria);
      return { rows, kpis, resourceNames, criteria };
    },
    async groups(criteria, dimension) {
      const { scope, rows, kpisOf, resourceNames } = await analysis(criteria);
      return groupRows(rows, dimension, { managerName: (id) => resourceNames.get(id) ?? id, matrix: scope.matrix }).map((g) => ({
        ...g,
        kpis: kpisOf(g.rows),
      }));
    },

    /** Listes de choix des filtres et formulaires (portefeuilles, programmes, directions, objectifs, personnes, années, niveaux de risque). */
    async lists() {
      const s = await loadScope();
      const d = s.data;
      return {
        portfolios: d.portfolios.filter((p) => p.status !== 'archived'),
        programs: d.programs,
        initiatives: d.initiatives,
        directions: d.directions.filter((x) => x.active !== false),
        objectives: d.strategicObjectives.filter((x) => x.active !== false),
        resources: s.resources,
        years: s.projects.map((p) => (p.plannedStart ? Number(p.plannedStart.slice(0, 4)) : undefined)).filter(Boolean),
        riskLevels: s.matrix.levels.map((l) => ({ value: l.code, label: l.label })),
        projects: s.projects,
      };
    },

    // ---- Vues enregistrées ----
    async listViews(kind) {
      const me = actor();
      return (await data()).savedViews
        .filter((v) => (!kind || v.kind === kind) && (v.shared || (me && v.ownerId === me)))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    async saveView(input) {
      manage();
      const record = {
        name: String(input.name ?? '').trim(),
        kind: input.kind,
        criteria: input.criteria ?? {},
        shared: input.shared ?? false,
      };
      const errors = validateView(record);
      if (Object.keys(errors).length) throw invalid(errors, 'La vue');
      const entity = { ...record, id: newId('vw', { now: now() }), ownerId: actor(), createdAt: stamp() };
      await write((d) => d.savedViews.push(entity));
      await log('view.save', 'view', entity.id, { newValue: { name: entity.name, kind: entity.kind, shared: entity.shared } });
      return entity;
    },
    async deleteView(id) {
      manage();
      const view = (await data()).savedViews.find((v) => v.id === id);
      if (!view) throw notFound('Vue');
      if (view.ownerId !== actor() && !auth.can(ADMIN))
        throw new AppError('E_FORBIDDEN', 'Seul l’auteur d’une vue ou un Administrateur peut la supprimer.');
      await write((d) => (d.savedViews = d.savedViews.filter((v) => v.id !== id)));
      await log('view.delete', 'view', id, { oldValue: { name: view.name } });
    },

    // ---- Situations figées et comparaison ----
    async listSnapshots() {
      return (await data()).snapshots.map(({ kpis: _k, ...meta }) => meta).sort((a, b) => (a.at < b.at ? 1 : -1));
    },
    async captureSnapshot({ label, criteria = {} }) {
      manage();
      const name = String(label ?? '').trim();
      if (!name || name.length > 60)
        throw invalid({ label: 'Le nom de la situation est obligatoire (60 caractères maximum).' }, 'La situation');
      const { kpis, rows } = await analysis(criteria);
      const snap = snapshotOf(kpis, {
        id: newId('snp', { now: now() }),
        label: name,
        at: stamp(),
        by: actor(),
        projectCount: rows.length,
        criteria,
      });
      await write((d) => {
        d.snapshots.push(snap);
        if (d.snapshots.length > MAX_SNAPSHOTS) d.snapshots.splice(0, d.snapshots.length - MAX_SNAPSHOTS);
      });
      await log('snapshot.create', 'snapshot', snap.id, { newValue: { label: name, projects: rows.length } });
      return snap;
    },
    async compare(fromId, toId = 'now') {
      const { snapshots } = await data();
      const from = snapshots.find((s) => s.id === fromId);
      if (!from) throw notFound('Situation');
      let to;
      if (toId === 'now') {
        const { kpis, rows } = await analysis(from.criteria ?? {});
        to = snapshotOf(kpis, { id: 'now', label: 'Situation actuelle', at: stamp(), projectCount: rows.length });
      } else {
        to = snapshots.find((s) => s.id === toId);
        if (!to) throw notFound('Situation');
      }
      return compareSnapshots(from, to);
    },
  };
  return api;
}
