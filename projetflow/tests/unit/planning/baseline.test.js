import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBaselineSnapshot, compareToBaseline, MAX_BASELINES, trimBaselines } from '../../../src/modules/planning/baseline-service.js';
import { T, M, cal } from '../../helpers/planning-fixtures.js';

const tasks = () => [
  T('a', 3, { start: '2026-03-02', end: '2026-03-04', progress: 100 }),
  T('b', 4, { start: '2026-03-05', end: '2026-03-10', progress: 50 }),
  { id: 'ph', projectId: 'prj_TEST', kind: 'phase', name: 'Phase', start: '2026-03-02', end: '2026-03-10' },
];
const milestones = () => [M('m', { date: '2026-03-10' })];

test('un instantané ne retient que les dates et durées des tâches et jalons (phases comprises dans leurs enfants)', () => {
  const snap = createBaselineSnapshot({
    name: 'Initiale',
    tasks: tasks(),
    milestones: milestones(),
    now: Date.parse('2026-03-02T09:00:00Z'),
    actorId: 'usr_X',
  });
  assert.equal(snap.name, 'Initiale');
  assert.equal(snap.createdAt, '2026-03-02T09:00:00.000Z');
  assert.equal(snap.createdBy, 'usr_X');
  assert.deepEqual(snap.tasks, [
    { taskId: 'a', start: '2026-03-02', end: '2026-03-04', durationDays: 3 },
    { taskId: 'b', start: '2026-03-05', end: '2026-03-10', durationDays: 4 },
  ]);
  assert.deepEqual(snap.milestones, [{ milestoneId: 'm', date: '2026-03-10' }]);
});

test('comparaison : écarts de début/fin en jours ouvrés (positif = en retard)', () => {
  const baseline = createBaselineSnapshot({ name: 'B0', tasks: tasks(), milestones: milestones(), now: 0, actorId: null });
  const moved = tasks();
  moved[1] = { ...moved[1], start: '2026-03-09', end: '2026-03-12' }; // +2 jours ouvrés
  const { rows, summary } = compareToBaseline({
    baseline,
    tasks: moved,
    milestones: [M('m', { date: '2026-03-12' })],
    calendar: cal(),
    today: '2026-03-11',
  });
  const b = rows.find((r) => r.id === 'b');
  assert.deepEqual([b.startVariance, b.endVariance, b.state], [2, 2, 'late']);
  assert.equal(rows.find((r) => r.id === 'a').endVariance, 0);
  assert.equal(rows.find((r) => r.id === 'm').endVariance, 2);
  assert.deepEqual([summary.baselineFinish, summary.currentFinish, summary.finishVariance], ['2026-03-10', '2026-03-12', 2]);
  assert.equal(summary.lateCount, 2);
});

test('prévu, réalisé et restant à partir de la durée et de l’avancement', () => {
  const baseline = createBaselineSnapshot({ name: 'B0', tasks: tasks(), milestones: [], now: 0, actorId: null });
  const { rows } = compareToBaseline({ baseline, tasks: tasks(), milestones: [], calendar: cal(), today: '2026-03-11' });
  const a = rows.find((r) => r.id === 'a');
  const b = rows.find((r) => r.id === 'b');
  assert.deepEqual([a.plannedDays, a.doneDays, a.remainingDays], [3, 3, 0]);
  assert.deepEqual([b.plannedDays, b.doneDays, b.remainingDays], [4, 2, 2]);
});

test('tâches ajoutées ou supprimées depuis la baseline signalées', () => {
  const baseline = createBaselineSnapshot({ name: 'B0', tasks: tasks(), milestones: [], now: 0, actorId: null });
  const current = [tasks()[0], T('nouvelle', 2, { start: '2026-03-11', end: '2026-03-12' })];
  const { rows, summary } = compareToBaseline({ baseline, tasks: current, milestones: [], calendar: cal(), today: '2026-03-11' });
  assert.equal(rows.find((r) => r.id === 'nouvelle').state, 'added');
  assert.equal(rows.find((r) => r.id === 'b').state, 'removed');
  assert.deepEqual([summary.addedCount, summary.removedCount], [1, 1]);
});

test('en avance : écart négatif', () => {
  const baseline = createBaselineSnapshot({ name: 'B0', tasks: tasks(), milestones: [], now: 0, actorId: null });
  const early = tasks();
  early[0] = { ...early[0], start: '2026-02-27', end: '2026-03-03' };
  const { rows } = compareToBaseline({ baseline, tasks: early, milestones: [], calendar: cal(), today: '2026-03-11' });
  assert.deepEqual([rows.find((r) => r.id === 'a').endVariance, rows.find((r) => r.id === 'a').state], [-1, 'early']);
});

test('au plus 3 baselines par projet : la plus ancienne est retirée', () => {
  assert.equal(MAX_BASELINES, 3);
  const list = [1, 2, 3].map((n) => ({ id: `b${n}`, createdAt: `2026-03-0${n}T00:00:00Z` }));
  assert.deepEqual(
    trimBaselines([...list, { id: 'b4', createdAt: '2026-03-04T00:00:00Z' }]).map((b) => b.id),
    ['b2', 'b3', 'b4'],
  );
  assert.equal(trimBaselines(list).length, 3);
});
