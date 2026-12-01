/**
 * Planification : calcul des dates (tâches « auto »), jalons, phases (cumul des enfants) et détection d'incohérences.
 * Fonctions pures : le service d'écriture (task-service) applique les changements dans une seule transaction.
 */
import { toDay, toIso } from './calendar.js';
import { computeCriticalPath, earliestStartFrom } from './critical-path-service.js';

const isPhase = (t) => t.kind === 'phase';
const live = (list) => list.filter((e) => !e.deletedAt);

/** Nœud de réseau d'un jalon : durée nulle, `start` = date si le jalon est en mode manuel. */
const milestoneNode = (m) => ({ ...m, isMilestone: true, durationDays: 0, start: m.mode === 'manual' ? m.date : undefined });

/**
 * @returns {{ ok: true, cpm: object, items: Map<string, { start: string, end: string }>, changes: object[], violations: object[] }
 *   | { ok: false, error: { code: 'cycle', cycle: string[] } }}
 */
export function computeSchedule({ tasks, milestones = [], calendar, projectStart }) {
  const nodes = [...live(tasks).filter((t) => !isPhase(t)), ...live(milestones).map(milestoneNode)];
  const cpm = computeCriticalPath({ nodes, calendar, projectStart });
  if (!cpm.ok) return cpm;

  const items = new Map();
  const changes = [];
  for (const node of nodes) {
    const calc = cpm.items.get(node.id);
    const manual = node.mode === 'manual';
    const start = manual && node.start ? node.start : toIso(calc.es);
    const end = node.isMilestone ? start : manual && node.end ? node.end : toIso(calc.ef);
    items.set(node.id, { start, end });
    const [previousStart, previousEnd] = node.isMilestone ? [node.date, node.date] : [node.start, node.end];
    if (start !== previousStart || end !== previousEnd)
      changes.push({ id: node.id, kind: node.isMilestone ? 'milestone' : 'task', start, end, previousStart, previousEnd });
  }

  // Un nœud manuel peut démarrer trop tôt par rapport à ses prédécesseurs : on le signale, on ne le déplace pas.
  const violations = [];
  for (const node of nodes) {
    if (node.mode !== 'manual' || !node.start) continue;
    const calc = cpm.items.get(node.id);
    for (const dep of node.dependencies ?? []) {
      const pred = cpm.items.get(dep.taskId);
      if (!pred) continue;
      const required = earliestStartFrom(
        { type: dep.type ?? 'FS', lag: dep.lagDays ?? 0 },
        pred,
        { durationDays: node.durationDays ?? 0 },
        calendar,
      );
      if (calc.es < required)
        violations.push({
          taskId: node.id,
          predecessorId: dep.taskId,
          code: 'dependency-violated',
          required: toIso(required),
          actual: toIso(calc.es),
        });
    }
  }
  return { ok: true, cpm, items, changes, violations };
}

/** Phases : début/fin extrêmes des enfants, avancement pondéré par la durée. Les phases sans enfant sont absentes. */
export function rollUpPhases(tasks) {
  const roll = new Map();
  for (const phase of live(tasks).filter(isPhase)) {
    const children = live(tasks).filter((t) => t.parentId === phase.id && !isPhase(t) && t.start && t.end);
    if (!children.length) continue;
    const durationDays = children.reduce((sum, c) => sum + (c.durationDays ?? 0), 0);
    const weighted = children.reduce((sum, c) => sum + (c.progress ?? 0) * (c.durationDays ?? 0), 0);
    roll.set(phase.id, {
      start: children.reduce((min, c) => (c.start < min ? c.start : min), children[0].start),
      end: children.reduce((max, c) => (c.end > max ? c.end : max), children[0].end),
      progress: durationDays ? Math.round(weighted / durationDays) : 0,
      durationDays,
    });
  }
  return roll;
}

const SEVERITY = { 'start-after-end': 'error', 'dependency-violated': 'error', 'constraint-violated': 'error', cycle: 'error' };

/**
 * Anomalies d'un planning : dates incohérentes, dépendances violées, contraintes impossibles, retards.
 * Les dates examinées sont celles ENREGISTRÉES (`start`, `end`, `date`).
 */
export function detectIssues({
  tasks,
  milestones = [],
  calendar,
  today,
  cpm,
  violations = [],
  doneStatuses = new Set(),
  projectStart,
  projectEnd,
}) {
  const issues = [];
  const add = (code, taskId, message) => issues.push({ code, taskId, severity: SEVERITY[code] ?? 'warning', message });
  const done = (t) => (t.progress ?? 0) >= 100 || doneStatuses.has(t.status);
  const outside = (date) => (projectStart && date < projectStart) || (projectEnd && date > projectEnd);

  for (const t of live(tasks).filter((x) => !isPhase(x))) {
    if (t.start && t.end) {
      if (t.start > t.end) add('start-after-end', t.id, `« ${t.name} » : la fin précède le début.`);
      else if (t.durationDays && toIso(calendar.endFromStart(toDay(t.start), t.durationDays)) !== t.end)
        add('duration-mismatch', t.id, `« ${t.name} » : la durée (${t.durationDays} j ouvrés) ne correspond pas aux dates.`);
      if (outside(t.start) || outside(t.end)) add('outside-project', t.id, `« ${t.name} » : dates hors de la période du projet.`);
      if (t.end < today && !done(t))
        add('late', t.id, `« ${t.name} » : en retard (échéance du ${t.end}, avancement ${t.progress ?? 0} %).`);
    }
    const calc = cpm?.items.get(t.id);
    if (calc && calc.totalFloat < 0 && t.constraint?.type === 'fnlt')
      add('constraint-violated', t.id, `« ${t.name} » : la contrainte « fin au plus tard » ne peut pas être tenue (${calc.totalFloat} j).`);
  }
  for (const m of live(milestones)) {
    if (m.date && outside(m.date)) add('outside-project', m.id, `« ${m.name} » : date hors de la période du projet.`);
    if (m.date && m.date < today && !done(m)) add('milestone-late', m.id, `Jalon « ${m.name} » : date dépassée sans être atteint.`);
    const calc = cpm?.items.get(m.id);
    if (calc && calc.totalFloat < 0 && m.constraint?.type === 'fnlt')
      add('constraint-violated', m.id, `Jalon « ${m.name} » : contrainte de date impossible.`);
  }
  const names = new Map([...tasks, ...milestones].map((e) => [e.id, e.name]));
  for (const v of violations)
    add(
      'dependency-violated',
      v.taskId,
      `« ${names.get(v.taskId)} » démarre le ${v.actual} alors que ses dépendances l’imposent au plus tôt le ${v.required}.`,
    );
  return issues;
}
