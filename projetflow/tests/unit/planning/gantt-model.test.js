import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRows, timelineRange, axisTicks, visibleRows, SCALES, ROW_HEIGHT } from '../../../src/modules/planning/gantt-model.js';
import { layoutPert } from '../../../src/modules/planning/pert-model.js';
import { toDay } from '../../../src/modules/planning/calendar.js';
import { T, M } from '../../helpers/planning-fixtures.js';

const phase = (id, order) => ({ id, projectId: 'prj_TEST', kind: 'phase', name: `Phase ${id}`, order });
const tasks = [
  phase('p1', 1),
  phase('p2', 5),
  T('a', 3, { parentId: 'p1', order: 2, start: '2026-03-02', end: '2026-03-04', assigneeId: 'r1', priority: 'high', status: 'todo' }),
  T('b', 2, { parentId: 'p1', order: 3, start: '2026-03-05', end: '2026-03-06', assigneeId: 'r2', priority: 'low', status: 'done' }),
  T('c', 1, { order: 4, start: '2026-03-09', end: '2026-03-09' }),
  T('d', 2, { parentId: 'p2', order: 6, start: '2026-03-10', end: '2026-03-11', assigneeId: 'r1', priority: 'high', status: 'todo' }),
];
const milestones = [M('m1', { phaseId: 'p1', date: '2026-03-06', ownerId: 'r1' }), M('m2', { date: '2026-03-31' })];
const ids = (rows) => rows.map((r) => r.id);

test('lignes : phases, leurs tâches et jalons, puis éléments hors phase', () => {
  const rows = buildRows({ tasks, milestones });
  assert.deepEqual(ids(rows), ['p1', 'a', 'b', 'm1', 'p2', 'd', 'c', 'm2']);
  assert.deepEqual(rows.map((r) => [r.type, r.depth]).slice(0, 4), [
    ['phase', 0],
    ['task', 1],
    ['task', 1],
    ['milestone', 1],
  ]);
});

test('filtres : responsable, statut, priorité, phase ; les phases vides disparaissent', () => {
  assert.deepEqual(ids(buildRows({ tasks, milestones, filters: { assigneeId: 'r1' } })), ['p1', 'a', 'm1', 'p2', 'd']);
  assert.deepEqual(ids(buildRows({ tasks, milestones, filters: { status: 'done' } })), ['p1', 'b']);
  assert.deepEqual(ids(buildRows({ tasks, milestones, filters: { priority: 'high' } })), ['p1', 'a', 'p2', 'd']);
  assert.deepEqual(ids(buildRows({ tasks, milestones, filters: { phaseId: 'p2' } })), ['p2', 'd']);
});

test('période affichée : bornes des dates, marge de part et d’autre ; défaut sans données', () => {
  const rows = buildRows({ tasks, milestones });
  const range = timelineRange(rows, 7);
  assert.equal(range.from, toDay('2026-03-02') - 7);
  assert.equal(range.to, toDay('2026-03-31') + 7);
  const empty = timelineRange([], 7, toDay('2026-03-02'));
  assert.equal(empty.to - empty.from > 30, true);
});

test('virtualisation : seules les lignes visibles (plus un tampon) sont retournées', () => {
  const win = visibleRows({ scrollTop: 300, viewportHeight: 300, count: 1000, overscan: 3 });
  assert.deepEqual([win.first, win.last], [10 - 3, 20 + 3 - 1]);
  assert.deepEqual(visibleRows({ scrollTop: 0, viewportHeight: 90, count: 2, overscan: 5 }), { first: 0, last: 1 });
  assert.equal(ROW_HEIGHT, 30);
  assert.deepEqual(visibleRows({ scrollTop: 0, viewportHeight: 0, count: 100, overscan: 0 }).last >= 0, true);
});

test('échelles : les quatre échelles existent et se resserrent', () => {
  assert.deepEqual(Object.keys(SCALES), ['day', 'week', 'month', 'quarter']);
  assert.ok(SCALES.day.px > SCALES.week.px && SCALES.week.px > SCALES.month.px && SCALES.month.px > SCALES.quarter.px);
});

test('axe temporel : mois et jours, semaines, trimestres, uniquement dans la fenêtre visible', () => {
  const from = toDay('2026-03-01');
  const to = toDay('2026-09-30');
  const day = axisTicks({ from, to, scale: 'day', px: 28, x0: 0, x1: 28 * 10 });
  assert.equal(day.top.length, 1);
  assert.match(day.top[0].label, /mars 2026/);
  assert.ok(day.bottom.length >= 10 && day.bottom.length <= 12);
  const week = axisTicks({ from, to, scale: 'week', px: 9, x0: 0, x1: 9 * 60 });
  assert.ok(week.bottom.every((t) => /^S\d+$/.test(t.label)));
  const quarter = axisTicks({ from, to, scale: 'quarter', px: 1, x0: 0, x1: 400 });
  assert.deepEqual(
    quarter.bottom.map((t) => t.label),
    ['T1', 'T2', 'T3'],
  );
  assert.deepEqual(
    quarter.top.map((t) => t.label),
    ['2026'],
  );
  const month = axisTicks({ from, to, scale: 'month', px: 3, x0: 0, x1: 700 });
  assert.equal(month.bottom.length, 7);
  assert.ok(day.bottom.length < 40, 'pas de graduation hors de la fenêtre');
});

test('PERT : rangs croissants le long des dépendances, aucun chevauchement, arêtes critiques', () => {
  const nodes = [
    T('a', 3),
    T('b', 2, { dependencies: [{ taskId: 'a' }] }),
    T('c', 4, { dependencies: [{ taskId: 'a' }] }),
    T('d', 2, { dependencies: [{ taskId: 'b' }, { taskId: 'c' }] }),
    M('m', { dependencies: [{ taskId: 'd' }] }),
  ];
  const analysis = {
    items: {
      a: { es: '2026-03-02', critical: true },
      b: { es: '2026-03-05', critical: false },
      c: { es: '2026-03-05', critical: true },
      d: { es: '2026-03-11', critical: true },
      m: { es: '2026-03-12', critical: true },
    },
  };
  const g = layoutPert({ nodes, analysis });
  const rank = Object.fromEntries(g.nodes.map((n) => [n.id, n.rank]));
  assert.deepEqual(rank, { a: 0, b: 1, c: 1, d: 2, m: 3 });
  for (const edge of g.edges) assert.ok(rank[edge.to] > rank[edge.from]);
  const boxes = g.nodes.map((n) => [n.x, n.y, n.w, n.h]);
  for (let i = 0; i < boxes.length; i += 1)
    for (let j = i + 1; j < boxes.length; j += 1)
      assert.equal(
        boxes[i][0] < boxes[j][0] + boxes[j][2] &&
          boxes[j][0] < boxes[i][0] + boxes[i][2] &&
          boxes[i][1] < boxes[j][1] + boxes[j][3] &&
          boxes[j][1] < boxes[i][1] + boxes[i][3],
        false,
        'chevauchement',
      );
  assert.deepEqual(
    g.edges
      .filter((e) => e.critical)
      .map((e) => `${e.from}>${e.to}`)
      .sort(),
    ['a>c', 'c>d', 'd>m'],
  );
  assert.ok(g.width > 0 && g.height > 0);
});

test('PERT : au-delà de la limite, le graphe est tronqué et signalé', () => {
  const nodes = Array.from({ length: 50 }, (_, i) => T(`t${i}`, 1, { dependencies: i ? [{ taskId: `t${i - 1}` }] : [] }));
  const g = layoutPert({ nodes, analysis: { items: {} }, maxNodes: 10 });
  assert.deepEqual([g.nodes.length, g.truncated], [10, true]);
});
