import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSchedule, rollUpPhases, detectIssues } from '../../../src/modules/planning/schedule-service.js';
import { T, M, D, cal } from '../../helpers/planning-fixtures.js';

const START = '2026-03-02';
const run = (tasks, milestones = [], options = {}) =>
  computeSchedule({ tasks, milestones, calendar: cal(options.holidays), projectStart: D(START) });
const dates = (r, id) => [r.items.get(id).start, r.items.get(id).end];

test('planification automatique : les tâches suivent leurs dépendances', () => {
  const r = run([T('a', 3), T('b', 2, { dependencies: [{ taskId: 'a' }] })]);
  assert.equal(r.ok, true);
  assert.deepEqual(dates(r, 'a'), ['2026-03-02', '2026-03-04']);
  assert.deepEqual(dates(r, 'b'), ['2026-03-05', '2026-03-06']);
  assert.deepEqual(r.changes.map((c) => c.id).sort(), ['a', 'b']);
});

test('seuls les éléments dont les dates changent figurent dans les changements', () => {
  const stored = [
    T('a', 5, { start: '2026-03-02', end: '2026-03-04' }),
    T('b', 2, { start: '2026-03-05', end: '2026-03-06', dependencies: [{ taskId: 'a' }] }),
  ];
  const r = run(stored);
  assert.deepEqual(dates(r, 'a'), ['2026-03-02', '2026-03-06'], 'durée allongée à 5 jours');
  assert.deepEqual(dates(r, 'b'), ['2026-03-09', '2026-03-10'], 'le successeur est décalé');
  assert.deepEqual(
    r.changes.map((c) => [c.id, c.previousStart, c.start]),
    [
      ['a', '2026-03-02', '2026-03-02'],
      ['b', '2026-03-05', '2026-03-09'],
    ].filter(([id]) => id === 'b' || id === 'a'),
  );
  const unchanged = run([T('a', 3, { start: '2026-03-02', end: '2026-03-04' })]);
  assert.deepEqual(unchanged.changes, []);
});

test('tâche manuelle : dates conservées, successeurs automatiques décalés', () => {
  const r = run([T('a', 2, { mode: 'manual', start: '2026-03-09', end: '2026-03-10' }), T('b', 1, { dependencies: [{ taskId: 'a' }] })]);
  assert.deepEqual(dates(r, 'a'), ['2026-03-09', '2026-03-10']);
  assert.deepEqual(dates(r, 'b'), ['2026-03-11', '2026-03-11']);
});

test('jalons : date calculée, ou conservée en mode manuel', () => {
  const r = run([T('a', 3)], [M('m', { dependencies: [{ taskId: 'a' }] }), M('f', { mode: 'manual', date: '2026-03-20' })]);
  assert.equal(r.items.get('m').start, '2026-03-04');
  assert.equal(r.items.get('f').start, '2026-03-20');
});

test('violation de dépendance sur une tâche manuelle : signalée avec la date minimale', () => {
  const r = run([T('a', 3), T('b', 2, { mode: 'manual', start: '2026-03-03', end: '2026-03-04', dependencies: [{ taskId: 'a' }] })]);
  assert.deepEqual(r.violations, [
    { taskId: 'b', predecessorId: 'a', code: 'dependency-violated', required: '2026-03-05', actual: '2026-03-03' },
  ]);
});

test('cycle : planification refusée', () => {
  const r = run([T('a', 1, { dependencies: [{ taskId: 'b' }] }), T('b', 1, { dependencies: [{ taskId: 'a' }] })]);
  assert.deepEqual([r.ok, r.error.code], [false, 'cycle']);
});

test('phases : dates et avancement déduits des enfants (pondérés par la durée)', () => {
  const tasks = [
    { id: 'ph', projectId: 'p', kind: 'phase', name: 'Phase 1' },
    T('x', 3, { parentId: 'ph', start: '2026-03-02', end: '2026-03-04', progress: 100 }),
    T('y', 2, { parentId: 'ph', start: '2026-03-05', end: '2026-03-06', progress: 0 }),
    T('z', 4, { start: '2026-03-02', end: '2026-03-05', progress: 50 }),
    { id: 'vide', projectId: 'p', kind: 'phase', name: 'Phase vide' },
  ];
  const roll = rollUpPhases(tasks);
  assert.deepEqual(roll.get('ph'), { start: '2026-03-02', end: '2026-03-06', progress: 60, durationDays: 5 });
  assert.equal(roll.has('vide'), false);
});

const base = {
  calendar: cal(),
  today: '2026-03-10',
  doneStatuses: new Set(['done']),
  projectStart: '2026-01-01',
  projectEnd: '2026-12-31',
};
const issues = (tasks, milestones = [], extra = {}) => {
  const schedule = computeSchedule({ tasks, milestones, calendar: base.calendar, projectStart: D('2026-03-02') });
  return detectIssues({ tasks, milestones, ...base, cpm: schedule.cpm, violations: schedule.violations, ...extra }).map((i) => [
    i.code,
    i.taskId,
  ]);
};

test('incohérences : début après fin, durée incohérente', () => {
  const early = { today: '2026-03-01' };
  assert.deepEqual(issues([T('a', 3, { mode: 'manual', start: '2026-03-05', end: '2026-03-02' })], [], early), [['start-after-end', 'a']]);
  assert.deepEqual(issues([T('a', 3, { mode: 'manual', start: '2026-03-02', end: '2026-03-06' })], [], early), [
    ['duration-mismatch', 'a'],
  ]);
});

test('retard : fin dépassée et non terminée ; pas de retard si terminée', () => {
  assert.deepEqual(issues([T('a', 3, { start: '2026-03-02', end: '2026-03-04', progress: 40 })]), [['late', 'a']]);
  assert.deepEqual(issues([T('a', 3, { start: '2026-03-02', end: '2026-03-04', progress: 100 })]), []);
  assert.deepEqual(issues([T('a', 3, { start: '2026-03-02', end: '2026-03-04', progress: 10, status: 'done' })]), []);
  assert.deepEqual(issues([], [M('m', { date: '2026-03-05' })]), [['milestone-late', 'm']]);
});

test('dates hors de la période du projet, dépendance violée, contrainte impossible', () => {
  assert.deepEqual(issues([T('a', 1, { mode: 'manual', start: '2027-02-01', end: '2027-02-01', progress: 0 })]), [
    ['outside-project', 'a'],
  ]);
  const violated = issues(
    [
      T('a', 3, { mode: 'manual', start: '2026-03-20', end: '2026-03-24' }),
      T('c', 2, { mode: 'manual', start: '2026-03-23', end: '2026-03-24', dependencies: [{ taskId: 'a' }] }),
    ],
    [],
    { today: '2026-03-01' },
  );
  assert.ok(violated.some(([code, id]) => code === 'dependency-violated' && id === 'c'));
  const impossible = issues([T('a', 3, { constraint: { type: 'fnlt', date: '2026-03-02' } })], [], { today: '2026-03-01' });
  assert.ok(impossible.some(([code]) => code === 'constraint-violated'));
});

test('planning sain : aucune anomalie', () => {
  assert.deepEqual(
    issues([
      T('a', 3, { start: '2026-03-02', end: '2026-03-04', progress: 100 }),
      T('b', 2, { start: '2026-03-05', end: '2026-03-06', progress: 100, dependencies: [{ taskId: 'a' }] }),
    ]),
    [],
  );
});

test('performance : 2 000 tâches planifiées en moins d’une seconde', () => {
  const tasks = Array.from({ length: 2000 }, (_, i) => T(`t${i}`, 1 + (i % 5), { dependencies: i ? [{ taskId: `t${i - 1}` }] : [] }));
  const started = performance.now();
  const r = run(tasks);
  assert.equal(r.ok, true);
  assert.ok(performance.now() - started < 1000);
});
