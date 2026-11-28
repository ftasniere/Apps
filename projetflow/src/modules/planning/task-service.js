/**
 * Service de planification : tâches, phases, jalons, dépendances, baselines, Kanban, chargement d'un planning analysé.
 * Chaque action est UNE transaction sur tasks.json : modification, contrôle des dépendances (cycles, références),
 * recalcul des dates (successeurs, phases), puis une seule écriture. Rien n'est écrit si une règle est violée.
 * Droits vérifiés ici (jamais seulement par l'interface) ; chaque modification est journalisée.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { diffObjects } from '../../core/diff.js';
import { createCalendar, toDay, toIso } from './calendar.js';
import { validateDependencies } from './dependency-service.js';
import { computeSchedule, detectIssues, rollUpPhases } from './schedule-service.js';
import { compareToBaseline, createBaselineSnapshot, MAX_BASELINES } from './baseline-service.js';
import { buildBoard, moveToStatus } from './kanban-service.js';
import { validateMilestone, validateTask } from './task-validator.js';

const TASK_FIELDS = [
  'custom',
  'name',
  'kind',
  'parentId',
  'mode',
  'durationDays',
  'start',
  'end',
  'constraint',
  'dependencies',
  'assigneeId',
  'status',
  'priority',
  'progress',
  'actualStart',
  'actualEnd',
  'labels',
  'description',
];
const MILESTONE_FIELDS = [
  'name',
  'date',
  'mode',
  'status',
  'deliverableId',
  'ownerId',
  'phaseId',
  'dependencies',
  'constraint',
  'description',
];
const OPTIONAL = [
  'parentId',
  'assigneeId',
  'start',
  'end',
  'actualStart',
  'actualEnd',
  'description',
  'constraint',
  'deliverableId',
  'ownerId',
  'phaseId',
  'date',
];
const AUDIT_CAP = 50;

const validationError = (errors, subject = 'L’élément') =>
  new AppError('E_VALIDATION', `${subject} contient des erreurs : ${Object.values(errors).join(' ')}`, { details: { errors } });
const notFound = (what = 'Élément') => new AppError('E_NOT_FOUND', `${what} introuvable.`);
const locked = () => new AppError('E_LOCKED', 'Un projet archivé n’est plus modifiable.');
const trimmed = (v) => (typeof v === 'string' ? v.trim() : v);
const clone = (v) => (v === undefined ? v : structuredClone(v));

function pick(input, fields) {
  const out = {};
  for (const key of fields) if (input[key] !== undefined) out[key] = trimmed(input[key]);
  for (const key of OPTIONAL) if (key in out && (out[key] === '' || out[key] === null)) out[key] = undefined;
  if (out.constraint && (out.constraint.type === 'asap' || !out.constraint.type)) out.constraint = undefined;
  if (Array.isArray(out.dependencies))
    out.dependencies = out.dependencies.map((d) => ({ taskId: d.taskId, type: d.type ?? 'FS', lagDays: d.lagDays ?? 0 }));
  if (Array.isArray(out.labels)) out.labels = out.labels.map(trimmed).filter(Boolean);
  return out;
}
const strip = (entity) => {
  for (const key of Object.keys(entity)) if (entity[key] === undefined) delete entity[key];
  return entity;
};

export function createPlanningService({
  repo,
  getProject,
  listResources,
  settings,
  customFields,
  getWeekdays,
  auth,
  audit,
  now = Date.now,
}) {
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const actorId = () => auth.state().user?.id ?? null;
  const log = (action, objectType, objectId, extra = {}) => audit.record({ action, actorId: actorId(), objectType, objectId, ...extra });

  async function calendar() {
    return createCalendar({
      holidays: (await settings.listHolidays()).map((h) => toDay(h.date)),
      ...(getWeekdays ? { weekdays: await getWeekdays() } : {}),
    });
  }
  async function context() {
    const [resources, workflow] = await Promise.all([listResources(), settings.getWorkflow()]);
    return { resourceIds: new Set(resources.map((r) => r.id)), statusCodes: new Set(workflow.map((s) => s.code)), workflow, resources };
  }
  async function editable(projectId) {
    const project = await getProject(projectId); // « introuvable » si le projet n'est pas visible
    auth.assertCan('tasks.manage', project);
    if (project.status === 'archived') throw locked();
    return project;
  }
  const mine = (list, projectId) => list.filter((e) => e.projectId === projectId && !e.deletedAt);
  const nodesOf = (draft, projectId) =>
    [...draft.tasks, ...draft.milestones.map((m) => ({ ...m, isMilestone: true }))].filter((n) => n.projectId === projectId);

  /** Refuse l'écriture si les dépendances du projet sont invalides (cycle, cible absente…). */
  function checkNetwork(draft, projectId) {
    const { valid, errors } = validateDependencies(nodesOf(draft, projectId));
    if (!valid)
      throw new AppError('E_VALIDATION', errors.map((e) => e.message).join(' '), {
        details: { errors: { dependencies: errors.map((e) => e.message).join(' ') }, dependencyErrors: errors },
      });
  }

  /** Recalcule dates des tâches/jalons automatiques et cumul des phases, dans le brouillon. */
  function reschedule(draft, project, cal, tools) {
    const tasks = mine(draft.tasks, project.id);
    const milestones = mine(draft.milestones, project.id);
    const result = computeSchedule({ tasks, milestones, calendar: cal, projectStart: toDay(project.plannedStart ?? today()) });
    if (!result.ok)
      throw new AppError('E_VALIDATION', 'Dépendance circulaire dans le planning.', {
        details: { errors: { dependencies: 'Dépendance circulaire.' } },
      });
    for (const change of result.changes) {
      const target = (change.kind === 'milestone' ? draft.milestones : draft.tasks).find((e) => e.id === change.id);
      if (change.kind === 'milestone') target.date = change.start;
      else Object.assign(target, { start: change.start, end: change.end });
      Object.assign(target, { updatedAt: tools.stamp, updatedBy: tools.actor });
    }
    const roll = rollUpPhases(mine(draft.tasks, project.id));
    for (const phase of mine(draft.tasks, project.id).filter((t) => t.kind === 'phase')) {
      const r = roll.get(phase.id);
      if (r) Object.assign(phase, { start: r.start, end: r.end, progress: r.progress });
      else for (const key of ['start', 'end', 'progress']) delete phase[key];
    }
    return result.changes.map((c) => c.id);
  }

  /** Transaction commune : `build` modifie le brouillon ; réseau contrôlé et planning recalculé avant l'écriture. */
  async function write(project, build) {
    const cal = await calendar();
    const { status, result } = await repo.transact((draft, tools) => {
      const out = build(draft, tools, cal);
      checkNetwork(draft, project.id);
      const moved = reschedule(draft, project, cal, tools);
      const focus = out.focusId
        ? (draft.tasks.find((t) => t.id === out.focusId) ?? draft.milestones.find((m) => m.id === out.focusId))
        : undefined;
      return { ...out, moved, entity: clone(focus) };
    });
    return { status, ...result };
  }

  async function recordRecompute(project, moved, exceptId) {
    const others = moved.filter((id) => id !== exceptId);
    if (others.length)
      await log('schedule.recompute', 'project', project.id, { newValue: { moved: others.length, ids: others.slice(0, AUDIT_CAP) } });
  }

  const summary = (e) =>
    Object.fromEntries(
      ['name', 'kind', 'durationDays', 'mode', 'assigneeId', 'status', 'date'].filter((k) => e[k] !== undefined).map((k) => [k, e[k]]),
    );
  const defaultStatus = (workflow) => (workflow.find((s) => s.category === 'todo') ?? workflow[0]).code;
  const nextOrder = (draft, projectId) => Math.max(0, ...draft.tasks.filter((t) => t.projectId === projectId).map((t) => t.order ?? 0)) + 1;

  async function findNode(id, snapshot) {
    const snap = snapshot ?? (await repo.snapshot());
    const task = snap.tasks.find((t) => t.id === id && !t.deletedAt);
    if (task) return { entity: task, isMilestone: false };
    const milestone = snap.milestones.find((m) => m.id === id && !m.deletedAt);
    if (milestone) return { entity: milestone, isMilestone: true };
    throw notFound('Tâche ou jalon');
  }

  const api = {
    /** Planning analysé d'un projet : tâches, jalons, baselines, chemin critique, anomalies. Lecture seule. */
    async load(projectId) {
      const project = await getProject(projectId);
      const [snap, ctx, cal] = await Promise.all([repo.snapshot(), context(), calendar()]);
      const tasks = mine(snap.tasks, projectId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const milestones = mine(snap.milestones, projectId);
      const baselines = mine(snap.baselines, projectId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const schedule = computeSchedule({ tasks, milestones, calendar: cal, projectStart: toDay(project.plannedStart ?? today()) });
      const doneStatuses = new Set(ctx.workflow.filter((s) => s.category === 'done').map((s) => s.code));
      let analysis;
      let issues;
      if (schedule.ok) {
        const iso = (d) => toIso(d);
        analysis = {
          ok: true,
          start: schedule.cpm.start === null ? null : iso(schedule.cpm.start),
          finish: schedule.cpm.finish === null ? null : iso(schedule.cpm.finish),
          durationDays: schedule.cpm.durationDays,
          criticalIds: schedule.cpm.criticalIds,
          items: Object.fromEntries(
            [...schedule.cpm.items].map(([id, i]) => [
              id,
              {
                es: iso(i.es),
                ef: iso(i.ef),
                ls: iso(i.ls),
                lf: iso(i.lf),
                totalFloat: i.totalFloat,
                critical: i.critical,
                fixed: i.fixed,
              },
            ]),
          ),
        };
        issues = detectIssues({
          tasks,
          milestones,
          calendar: cal,
          today: today(),
          cpm: schedule.cpm,
          violations: schedule.violations,
          doneStatuses,
          projectStart: project.plannedStart,
          projectEnd: project.plannedEnd,
        });
      } else {
        analysis = { ok: false, error: schedule.error };
        issues = [
          {
            code: 'cycle',
            taskId: schedule.error.cycle[0],
            severity: 'error',
            message: `Dépendance circulaire : ${schedule.error.cycle.map((id) => [...tasks, ...milestones].find((n) => n.id === id)?.name ?? id).join(' → ')}.`,
          },
        ];
      }
      return {
        project,
        tasks,
        milestones,
        baselines,
        workflow: ctx.workflow,
        resources: ctx.resources,
        holidays: (await settings.listHolidays()).map((h) => h.date),
        weekdays: getWeekdays ? await getWeekdays() : undefined,
        analysis,
        issues,
        today: today(),
        editable: auth.can('tasks.manage', project) && project.status !== 'archived',
      };
    },

    async createTask(projectId, input) {
      const project = await editable(projectId);
      const [ctx, snap, cal] = await Promise.all([context(), repo.snapshot(), calendar()]);
      const phases = mine(snap.tasks, projectId).filter((t) => t.kind === 'phase');
      const isPhase = input.kind === 'phase';
      const base = isPhase
        ? { kind: 'phase' }
        : { kind: 'task', mode: 'auto', priority: 'medium', progress: 0, status: defaultStatus(ctx.workflow), dependencies: [] };
      const candidate = strip({ ...base, ...pick(input, isPhase ? ['name', 'kind'] : TASK_FIELDS), projectId });
      if (customFields && !isPhase) {
        candidate.custom = await customFields.prepare('task', candidate.custom, { entityValues: candidate });
        if (!Object.keys(candidate.custom).length) delete candidate.custom;
      }
      const { valid, errors } = validateTask(candidate, { ...ctx, phaseIds: new Set(phases.map((p) => p.id)) });
      if (!valid) throw validationError(errors, 'La tâche');
      if (candidate.mode === 'manual' && !candidate.end)
        candidate.end = toIso(cal.endFromStart(toDay(candidate.start), candidate.durationDays));

      const out = await write(project, (draft, tools) => {
        const entity = {
          ...candidate,
          id: newId(isPhase ? 'tsk' : 'tsk', { now: now() }),
          order: nextOrder(draft, projectId),
          createdAt: tools.stamp,
          createdBy: tools.actor,
        };
        draft.tasks.push(entity);
        return { focusId: entity.id };
      });
      await log('task.create', 'task', out.entity.id, { newValue: summary(out.entity) });
      await recordRecompute(project, out.moved, out.entity.id);
      return { task: out.entity, status: out.status };
    },

    createPhase: (projectId, { name }) => api.createTask(projectId, { kind: 'phase', name }),

    async updateTask(taskId, patch) {
      const { entity: existing, isMilestone } = await findNode(taskId);
      if (isMilestone) throw notFound('Tâche');
      const project = await editable(existing.projectId);
      const [ctx, snap, cal] = await Promise.all([context(), repo.snapshot(), calendar()]);
      const phases = mine(snap.tasks, project.id).filter((t) => t.kind === 'phase');
      const changes = pick(patch, existing.kind === 'phase' ? ['name'] : TASK_FIELDS.filter((f) => f !== 'kind'));
      const candidate = strip({ ...existing, ...changes });
      for (const [key, value] of Object.entries(changes)) if (value === undefined) delete candidate[key];
      if (customFields && changes.custom !== undefined) {
        changes.custom = await customFields.prepare('task', changes.custom, { entityValues: candidate, previous: existing.custom });
        candidate.custom = changes.custom;
      }
      if (
        existing.kind !== 'phase' &&
        candidate.mode === 'manual' &&
        (changes.durationDays !== undefined || changes.start !== undefined) &&
        changes.end === undefined &&
        candidate.start
      ) {
        candidate.end = toIso(cal.endFromStart(toDay(candidate.start), candidate.durationDays));
        changes.end = candidate.end;
      }
      const { valid, errors } = validateTask(candidate, { ...ctx, phaseIds: new Set(phases.map((p) => p.id)) });
      if (!valid) throw validationError(errors, 'La tâche');

      let previous;
      const out = await write(project, (draft, tools) => {
        const target = draft.tasks.find((t) => t.id === taskId);
        if (!target) throw notFound('Tâche');
        previous = clone(target);
        Object.assign(target, changes, { updatedAt: tools.stamp, updatedBy: tools.actor });
        strip(target);
        return { focusId: taskId };
      });
      const { oldValue, newValue } = diffObjects(previous, out.entity);
      if (Object.keys(newValue).length + Object.keys(oldValue).length) await log('task.update', 'task', taskId, { oldValue, newValue });
      await recordRecompute(project, out.moved, taskId);
      return { task: out.entity, status: out.status };
    },

    /** Édition directe (Gantt) : la tâche passe en mode manuel à la nouvelle date de début ; les successeurs suivent. */
    async moveTask(taskId, { start }) {
      const { entity } = await findNode(taskId);
      if (entity.kind === 'phase') throw new AppError('E_VALIDATION', 'Une phase suit ses tâches : déplacez ses tâches.');
      const cal = await calendar();
      const first = cal.nextWorking(toDay(start));
      return api.updateTask(taskId, { mode: 'manual', start: toIso(first), end: toIso(cal.endFromStart(first, entity.durationDays)) });
    },

    /** Édition directe (Gantt) : nouvelle date de fin → nouvelle durée en jours ouvrés. */
    async resizeTask(taskId, { end }) {
      const { entity } = await findNode(taskId);
      const cal = await calendar();
      const startDay = cal.nextWorking(toDay(entity.start ?? today()));
      const days = cal.countWorking(startDay, toDay(end));
      if (days < 1) throw validationError({ end: 'La fin doit être le jour de début ou après.' }, 'La tâche');
      return api.updateTask(taskId, { durationDays: days });
    },

    async deleteTask(taskId, { reason } = {}) {
      const { entity: existing } = await findNode(taskId);
      const project = await editable(existing.projectId);
      const detached = [];
      const out = await write(project, (draft, tools) => {
        const target = draft.tasks.find((t) => t.id === taskId);
        Object.assign(target, { deletedAt: tools.stamp, deletedBy: tools.actor, ...(reason ? { deletionReason: reason } : {}) });
        // Les éléments qui dépendaient de cette tâche perdent la dépendance ; les enfants d'une phase sont détachés.
        for (const node of [...draft.tasks, ...draft.milestones]) {
          if (node.projectId !== project.id || node.deletedAt) continue;
          const before = node.dependencies?.length ?? 0;
          if (before) node.dependencies = node.dependencies.filter((d) => d.taskId !== taskId);
          if (node.dependencies?.length !== before) detached.push(node.id);
          if (node.parentId === taskId) {
            delete node.parentId;
            detached.push(node.id);
          }
        }
        return { focusId: taskId };
      });
      await log(existing.kind === 'phase' ? 'task.delete' : 'task.delete', 'task', taskId, {
        oldValue: summary(existing),
        ...(detached.length ? { newValue: { detached: detached.slice(0, AUDIT_CAP) } } : {}),
        ...(reason ? { reason } : {}),
      });
      await recordRecompute(project, out.moved, taskId);
      return { status: out.status };
    },

    async duplicateTask(taskId) {
      const { entity: source, isMilestone } = await findNode(taskId);
      if (isMilestone || source.kind === 'phase') throw new AppError('E_VALIDATION', 'Seules les tâches peuvent être dupliquées.');
      const ctx = await context();
      const copy = {
        name: `${source.name} (copie)`.slice(0, 120),
        parentId: source.parentId,
        durationDays: source.durationDays,
        constraint: source.constraint,
        dependencies: clone(source.dependencies ?? []),
        assigneeId: source.assigneeId,
        priority: source.priority,
        labels: clone(source.labels),
        description: source.description,
        status: defaultStatus(ctx.workflow),
        progress: 0,
      };
      const { task, status } = await api.createTask(source.projectId, copy);
      await log('task.duplicate', 'task', task.id, { newValue: { duplicatedFrom: source.id } });
      return { task, status };
    },

    async createMilestone(projectId, input) {
      const project = await editable(projectId);
      const [ctx, snap] = await Promise.all([context(), repo.snapshot()]);
      const picked = pick(input, MILESTONE_FIELDS);
      const hasDeps = (picked.dependencies ?? []).length > 0;
      const candidate = strip({
        status: defaultStatus(ctx.workflow),
        dependencies: [],
        mode: picked.mode ?? (picked.date && !hasDeps ? 'manual' : 'auto'),
        ...picked,
        projectId,
      });
      const phaseIds = new Set(
        mine(snap.tasks, projectId)
          .filter((t) => t.kind === 'phase')
          .map((p) => p.id),
      );
      const { valid, errors } = validateMilestone(candidate, { ...ctx, phaseIds });
      if (!valid) throw validationError(errors, 'Le jalon');
      const out = await write(project, (draft, tools) => {
        const entity = { ...candidate, id: newId('mst', { now: now() }), createdAt: tools.stamp, createdBy: tools.actor };
        draft.milestones.push(entity);
        return { focusId: entity.id };
      });
      await log('milestone.create', 'milestone', out.entity.id, { newValue: summary(out.entity) });
      await recordRecompute(project, out.moved, out.entity.id);
      return { milestone: out.entity, status: out.status };
    },

    async updateMilestone(milestoneId, patch) {
      const { entity: existing, isMilestone } = await findNode(milestoneId);
      if (!isMilestone) throw notFound('Jalon');
      const project = await editable(existing.projectId);
      const [ctx, snap] = await Promise.all([context(), repo.snapshot()]);
      const changes = pick(patch, MILESTONE_FIELDS);
      const candidate = strip({ ...existing, ...changes });
      for (const [key, value] of Object.entries(changes)) if (value === undefined) delete candidate[key];
      const phaseIds = new Set(
        mine(snap.tasks, project.id)
          .filter((t) => t.kind === 'phase')
          .map((p) => p.id),
      );
      const { valid, errors } = validateMilestone(candidate, { ...ctx, phaseIds });
      if (!valid) throw validationError(errors, 'Le jalon');
      let previous;
      const out = await write(project, (draft, tools) => {
        const target = draft.milestones.find((m) => m.id === milestoneId);
        previous = clone(target);
        Object.assign(target, changes, { updatedAt: tools.stamp, updatedBy: tools.actor });
        strip(target);
        return { focusId: milestoneId };
      });
      const { oldValue, newValue } = diffObjects(previous, out.entity);
      if (Object.keys(newValue).length + Object.keys(oldValue).length)
        await log('milestone.update', 'milestone', milestoneId, { oldValue, newValue });
      await recordRecompute(project, out.moved, milestoneId);
      return { milestone: out.entity, status: out.status };
    },

    moveMilestone: (milestoneId, { date }) => api.updateMilestone(milestoneId, { mode: 'manual', date }),

    async deleteMilestone(milestoneId, { reason } = {}) {
      const { entity: existing, isMilestone } = await findNode(milestoneId);
      if (!isMilestone) throw notFound('Jalon');
      const project = await editable(existing.projectId);
      const out = await write(project, (draft, tools) => {
        const target = draft.milestones.find((m) => m.id === milestoneId);
        Object.assign(target, { deletedAt: tools.stamp, deletedBy: tools.actor, ...(reason ? { deletionReason: reason } : {}) });
        for (const node of [...draft.tasks, ...draft.milestones])
          if (node.projectId === project.id && !node.deletedAt && node.dependencies?.length)
            node.dependencies = node.dependencies.filter((d) => d.taskId !== milestoneId);
        return { focusId: milestoneId };
      });
      await log('milestone.delete', 'milestone', milestoneId, { oldValue: summary(existing), ...(reason ? { reason } : {}) });
      await recordRecompute(project, out.moved, milestoneId);
      return { status: out.status };
    },

    /** Ajoute un lien « prédécesseur → nœud » (tâche ou jalon). Refusé en cas de cycle ou de référence invalide. */
    async addDependency(nodeId, { predecessorId, type = 'FS', lagDays = 0 }) {
      const { entity, isMilestone } = await findNode(nodeId);
      const dependencies = [...(entity.dependencies ?? []), { taskId: predecessorId, type, lagDays }];
      return isMilestone ? api.updateMilestone(nodeId, { dependencies }) : api.updateTask(nodeId, { dependencies });
    },

    async removeDependency(nodeId, predecessorId) {
      const { entity, isMilestone } = await findNode(nodeId);
      const dependencies = (entity.dependencies ?? []).filter((d) => d.taskId !== predecessorId);
      return isMilestone ? api.updateMilestone(nodeId, { dependencies }) : api.updateTask(nodeId, { dependencies });
    },

    /** Recalcule le planning (dates des tâches automatiques, phases) sans autre modification. */
    async recompute(projectId) {
      const project = await editable(projectId);
      const out = await write(project, () => ({}));
      await recordRecompute(project, out.moved);
      return { moved: out.moved.length, status: out.status };
    },

    async setBaseline(projectId, { name }) {
      const project = await editable(projectId);
      const label = String(name ?? '').trim();
      if (!label || label.length > 60)
        throw validationError({ name: 'Le nom de la baseline est obligatoire (60 caractères maximum).' }, 'La baseline');
      let removed = [];
      const out = await write(project, (draft, tools) => {
        const snapshot = createBaselineSnapshot({
          name: label,
          tasks: mine(draft.tasks, projectId),
          milestones: mine(draft.milestones, projectId),
          now: now(),
          actorId: tools.actor,
        });
        const entity = { ...snapshot, id: newId('bsl', { now: now() }), projectId };
        draft.baselines.push(entity);
        // Au plus MAX_BASELINES actives par projet : la plus ancienne est retirée (suppression logique).
        const active = mine(draft.baselines, projectId).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
        removed = active.slice(0, Math.max(0, active.length - MAX_BASELINES));
        for (const old of removed) Object.assign(old, { deletedAt: tools.stamp, deletedBy: tools.actor });
        return { focusId: undefined, baselineId: entity.id };
      });
      await log('baseline.create', 'baseline', out.baselineId, {
        newValue: { name: label, projectId, replaced: removed.map((b) => b.id) },
      });
      return { baselineId: out.baselineId, status: out.status };
    },

    /** Prévu (baseline) / réalisé / restant ; sans `baselineId`, la plus récente. */
    async compareBaseline(projectId, baselineId) {
      const data = await api.load(projectId);
      const baseline = baselineId ? data.baselines.find((b) => b.id === baselineId) : data.baselines[0];
      if (!baseline) throw new AppError('E_NOT_FOUND', 'Aucune baseline définie pour ce projet.');
      return {
        baseline,
        ...compareToBaseline({
          baseline,
          tasks: data.tasks,
          milestones: data.milestones,
          calendar: createCalendar({ holidays: data.holidays.map(toDay), weekdays: data.weekdays }),
        }),
      };
    },

    /** Kanban : change le statut d'une tâche selon les règles du workflow. */
    async moveCard(taskId, status) {
      const { entity: existing, isMilestone } = await findNode(taskId);
      if (isMilestone || existing.kind === 'phase') throw new AppError('E_VALIDATION', 'Seules les tâches se déplacent dans le Kanban.');
      const project = await editable(existing.projectId);
      const [ctx, snap] = await Promise.all([context(), repo.snapshot()]);
      const board = buildBoard({ tasks: mine(snap.tasks, project.id), workflow: ctx.workflow });
      const counts = Object.fromEntries(board.columns.map((c) => [c.code, c.count]));
      const { patch, wipExceeded } = moveToStatus(existing, status, ctx.workflow, { today: today(), currentCounts: counts });
      if (patch.status === existing.status) return { task: existing, status: 'unchanged', wipExceeded: false };
      const { task, status: writeStatus } = await api.updateTask(taskId, patch);
      return { task, status: writeStatus, wipExceeded };
    },
  };
  return api;
}
