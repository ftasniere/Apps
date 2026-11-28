import '../../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGanttChart } from '../../../src/ui/components/gantt-chart.js';
import { dependencyPath } from '../../../src/ui/components/gantt-dependency.js';
import { createPertChart } from '../../../src/ui/components/pert-chart.js';
import { createKanbanBoard } from '../../../src/ui/components/kanban-board.js';
import { createCalendarView, monthGrid } from '../../../src/ui/components/calendar-view.js';
import { buildBoard, DEFAULT_WORKFLOW } from '../../../src/modules/planning/kanban-service.js';
import { T, M, cal } from '../../helpers/planning-fixtures.js';

const resources = [
  { id: 'r1', displayName: 'Alex Exemple' },
  { id: 'r2', displayName: 'Sam Exemple' },
];
const phase = {
  id: 'ph',
  projectId: 'prj_TEST',
  kind: 'phase',
  name: 'Conception',
  order: 1,
  start: '2026-03-02',
  end: '2026-03-06',
  progress: 40,
};
const tasks = [
  phase,
  T('a', 3, { parentId: 'ph', order: 2, start: '2026-03-02', end: '2026-03-04', progress: 40, assigneeId: 'r1', priority: 'high' }),
  T('b', 2, { parentId: 'ph', order: 3, start: '2026-03-05', end: '2026-03-06', assigneeId: 'r2', dependencies: [{ taskId: 'a' }] }),
];
const milestones = [M('m', { date: '2026-03-06', dependencies: [{ taskId: 'b' }], ownerId: 'r1' })];
const analysis = {
  ok: true,
  items: {
    a: { es: '2026-03-02', ef: '2026-03-04', ls: '2026-03-02', lf: '2026-03-04', totalFloat: 0, critical: true },
    b: { es: '2026-03-05', ef: '2026-03-06', ls: '2026-03-05', lf: '2026-03-06', totalFloat: 0, critical: true },
    m: { es: '2026-03-06', ef: '2026-03-06', ls: '2026-03-06', lf: '2026-03-06', totalFloat: 0, critical: true },
  },
};
const data = { tasks, milestones, analysis, resources, today: '2026-03-09' };
const chart = (extra = {}) => createGanttChart({ data, calendar: cal(), editable: true, ...extra });
const bar = (c, id) => c.querySelector(`.gantt-bar[data-id="${id}"]`);
const key = (el, k, init = {}) =>
  el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
const pointer = (target, type, clientX) => target.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX }));

test('Gantt : phases, tâches et jalons (losange) dessinés, avancement et chemin critique visibles', () => {
  const c = chart();
  assert.deepEqual(
    [...c.querySelectorAll('.gantt-bar')].map((b) => b.dataset.id),
    ['ph', 'a', 'b', 'm'],
  );
  assert.equal(c.querySelectorAll('polygon.gantt-diamond').length, 1);
  assert.equal(c.querySelector('polygon.gantt-diamond').getAttribute('points').split(' ').length, 4);
  const taskBar = bar(c, 'a');
  const width = Number(taskBar.querySelector('.gantt-task').getAttribute('width'));
  assert.equal(Number(taskBar.querySelector('.gantt-progress').getAttribute('width')), width * 0.4);
  assert.equal(taskBar.dataset.critical, 'true');
  assert.ok(taskBar.classList.contains('gantt-bar--critical'));
});

test('Gantt : dépendances tracées, critiques mises en évidence', () => {
  const c = chart();
  const links = [...c.querySelectorAll('path.gantt-dep')].map((p) => `${p.dataset.from}>${p.dataset.to}:${p.dataset.type}`);
  assert.deepEqual(links.sort(), ['a>b:FS', 'b>m:FS']);
  assert.equal(c.querySelectorAll('path.gantt-dep--critical').length, 2);
});

test('Gantt : alternative textuelle complète (étiquette ARIA), focalisable', () => {
  const c = chart();
  const label = bar(c, 'a').getAttribute('aria-label');
  assert.match(label, /Tâche « Tâche a »/);
  assert.match(label, /2 mars 2026 au 4 mars 2026/);
  assert.match(label, /durée 3 jours ouvrés/);
  assert.match(label, /avancement 40 %/);
  assert.match(label, /Responsable : Alex Exemple/);
  assert.match(label, /Chemin critique/);
  assert.match(bar(c, 'm').getAttribute('aria-label'), /Jalon « Jalon m » le 6 mars 2026/);
  assert.equal(bar(c, 'a').getAttribute('tabindex'), '0');
  assert.equal(c.getAttribute('role'), 'region');
});

test('Gantt : info-bulle au focus et au survol, masquée à la sortie', () => {
  const c = chart();
  const tip = c.querySelector('[role="tooltip"]');
  assert.equal(tip.hidden, true);
  bar(c, 'a').dispatchEvent(new window.Event('focus'));
  assert.equal(tip.hidden, false);
  assert.match(tip.textContent, /avancement 40 %/);
  bar(c, 'a').dispatchEvent(new window.Event('blur'));
  assert.equal(tip.hidden, true);
  bar(c, 'b').dispatchEvent(new window.Event('pointerenter'));
  assert.match(tip.textContent, /Tâche b/);
});

test('Gantt : l’axe, le zoom et l’échelle modifient la largeur de la ligne de temps', () => {
  const c = chart();
  const width = () => Number(c.querySelector('.gantt__body').getAttribute('width'));
  const week = width();
  c.update({ scale: 'day' });
  assert.ok(width() > week);
  c.update({ scale: 'quarter' });
  assert.ok(width() < week);
  c.update({ scale: 'week', zoom: 2 });
  assert.equal(Math.round(width() / week), 2);
  assert.ok(c.querySelectorAll('.gantt__header text').length > 0);
});

test('Gantt : filtres par responsable, statut, phase et priorité', () => {
  const c = chart();
  c.update({ filters: { assigneeId: 'r2' } });
  assert.deepEqual(
    c.rows().map((r) => r.id),
    ['ph', 'b'],
  );
  c.update({ filters: { priority: 'high' } });
  assert.deepEqual(
    c.rows().map((r) => r.id),
    ['ph', 'a'],
  );
});

test('Gantt : lecture seule (pas de poignée, pas d’édition clavier) ; Entrée ouvre l’élément', () => {
  const selected = [];
  const moved = [];
  const c = chart({ editable: false, onMove: (...a) => moved.push(a), onSelect: (row) => selected.push(row.id) });
  assert.equal(c.querySelectorAll('.gantt-handle').length, 0);
  key(bar(c, 'a'), 'ArrowRight');
  key(bar(c, 'a'), 'Enter');
  assert.deepEqual([moved.length, selected], [0, ['a']]);
});

test('Gantt : édition au clavier (flèches = ±1 jour ouvré, Entrée valide, Échap annule)', () => {
  const moved = [];
  const resized = [];
  const c = chart({ onMove: (id, change) => moved.push([id, change]), onResize: (id, change) => resized.push([id, change]) });
  key(bar(c, 'a'), 'ArrowRight');
  assert.match(c.querySelector('[data-role="gantt-live"]').textContent, /Début le 2026-03-03/);
  key(bar(c, 'a'), 'Enter');
  assert.deepEqual(moved, [['a', { start: '2026-03-03' }]]);
  key(bar(c, 'a'), 'ArrowLeft');
  key(bar(c, 'a'), 'Escape');
  key(bar(c, 'a'), 'Enter');
  assert.equal(moved.length, 1, 'annulé : aucune modification');
  key(bar(c, 'b'), 'ArrowRight', { shiftKey: true });
  key(bar(c, 'b'), 'Enter');
  assert.deepEqual(resized, [['b', { end: '2026-03-09' }]]);
  key(bar(c, 'm'), 'ArrowRight');
  key(bar(c, 'm'), 'Enter');
  assert.deepEqual(moved.at(-1), ['m', { date: '2026-03-09' }]);
  key(bar(c, 'ph'), 'ArrowRight');
  key(bar(c, 'ph'), 'Enter');
  assert.equal(moved.length, 2, 'une phase ne se déplace pas');
});

test('Gantt : glisser la barre (souris/tactile) déplace la tâche ; la poignée change la durée', () => {
  const moved = [];
  const resized = [];
  const c = chart({ onMove: (id, change) => moved.push([id, change]), onResize: (id, change) => resized.push([id, change]) });
  const px = 9; // échelle « semaine »
  pointer(bar(c, 'a').querySelector('.gantt-task'), 'pointerdown', 100);
  pointer(window, 'pointermove', 100 + px * 3);
  pointer(window, 'pointerup', 100 + px * 3);
  assert.deepEqual(moved, [['a', { start: '2026-03-05' }]]);
  pointer(bar(c, 'a').querySelector('.gantt-handle'), 'pointerdown', 200);
  pointer(window, 'pointermove', 200 + px * 2);
  pointer(window, 'pointerup', 200 + px * 2);
  assert.deepEqual(resized, [['a', { end: '2026-03-06' }]]);
  pointer(bar(c, 'b').querySelector('.gantt-task'), 'pointerdown', 50);
  pointer(window, 'pointerup', 50);
  assert.equal(moved.length, 1, 'un simple clic ne modifie rien');
});

test('Gantt : 300 tâches → rendu virtualisé (nombre de nœuds borné) et défilement', async () => {
  const many = Array.from({ length: 300 }, (_, i) =>
    T(`t${i}`, 2, { order: i + 1, start: '2026-03-02', end: '2026-03-03', dependencies: i ? [{ taskId: `t${i - 1}` }] : [] }),
  );
  const big = createGanttChart({
    data: { tasks: many, milestones: [], analysis: { items: {} }, resources, today: '2026-03-09' },
    calendar: cal(),
  });
  assert.equal(big.rows().length, 300);
  assert.ok(big.drawnRowCount() < 60, `trop de barres : ${big.drawnRowCount()}`);
  assert.ok(big.querySelectorAll('.gantt-dep').length < 60);
  Object.defineProperty(big, 'scrollTop', { value: 3000, configurable: true });
  big.dispatchEvent(new window.Event('scroll'));
  await new Promise((r) => setTimeout(r, 60));
  const ids = [...big.querySelectorAll('.gantt-bar')].map((b) => Number(b.dataset.id.slice(1)));
  assert.ok(Math.min(...ids) >= 90 && Math.max(...ids) <= 140, `fenêtre inattendue : ${Math.min(...ids)}–${Math.max(...ids)}`);
  assert.equal(big.querySelector('.gantt__rows').style.height, `${300 * 30}px`);
});

test('dependencyPath : tracé orthogonal pour FS, SS, FF, SF', () => {
  const from = { x1: 10, x2: 60, y: 15 };
  const to = { x1: 80, x2: 130, y: 45 };
  for (const type of ['FS', 'SS', 'FF', 'SF']) {
    const d = dependencyPath({ type, from, to });
    assert.match(d, /^M[\d.-]+,15 H/, type);
    assert.match(d, /V45/, type);
    assert.ok(!/[CQ]/.test(d), 'segments orthogonaux uniquement');
  }
  assert.match(dependencyPath({ type: 'FS', from, to }), /^M60,15 H70 V45 H80$/);
});

test('PERT : un nœud par tâche/jalon avec durée, dates au plus tôt/tard, marge et chemin critique', () => {
  const p = createPertChart({ tasks, milestones, analysis });
  const nodes = [...p.querySelectorAll('.pert-node')];
  assert.deepEqual(nodes.map((n) => n.dataset.id).sort(), ['a', 'b', 'm']);
  assert.equal(p.querySelectorAll('.pert-edge').length, 2);
  assert.equal(p.querySelectorAll('.pert-edge--critical').length, 2);
  const label = nodes.find((n) => n.dataset.id === 'a').getAttribute('aria-label');
  assert.match(label, /durée 3 jour/);
  assert.match(label, /début au plus tôt 2026-03-02/);
  assert.match(label, /fin au plus tard 2026-03-04/);
  assert.match(label, /marge totale 0/);
  assert.match(label, /chemin critique/);
  assert.match(nodes[0].textContent, /Durée/);
});

test('PERT : limite d’affichage signalée', () => {
  const many = Array.from({ length: 30 }, (_, i) => T(`t${i}`, 1, { dependencies: i ? [{ taskId: `t${i - 1}` }] : [] }));
  const p = createPertChart({ tasks: many, milestones: [], analysis: { items: {} }, maxNodes: 10 });
  assert.equal(p.querySelectorAll('.pert-node').length, 10);
  assert.match(p.textContent, /limité aux 10 premiers/);
});

const board = () =>
  buildBoard({
    tasks: [
      T('x', 2, { status: 'todo', assigneeId: 'r1', priority: 'high', labels: ['api'], end: '2026-03-04', progress: 20 }),
      T('y', 1, { status: 'in_progress' }),
      T('z', 1, { status: 'done', progress: 100, end: '2026-03-04' }),
    ],
    workflow: DEFAULT_WORKFLOW,
  });

test('Kanban : colonnes configurables, compteurs, cartes complètes', () => {
  const el = createKanbanBoard({ board: board(), resources, editable: true, today: '2026-03-09', onMove() {}, onOpen() {} });
  assert.deepEqual(
    [...el.querySelectorAll('.kanban-column')].map((c) => [c.dataset.status, c.querySelector('[data-role="count"]').textContent]),
    [
      ['todo', '1'],
      ['in_progress', '1'],
      ['review', '0'],
      ['done', '1'],
    ],
  );
  const card = el.querySelector('[data-task-id="x"]');
  assert.match(card.textContent, /Priorité : Haute/);
  assert.match(card.textContent, /Alex Exemple/);
  assert.match(card.textContent, /04\/03\/2026 \(en retard\)/);
  assert.match(card.textContent, /api/);
  assert.match(card.textContent, /Avancement : 20 %/);
  assert.doesNotMatch(el.querySelector('[data-task-id="z"]').textContent, /en retard/, 'une tâche terminée n’est jamais en retard');
});

test('Kanban : glisser-déposer d’une carte vers une autre colonne', () => {
  const moves = [];
  const el = createKanbanBoard({
    board: board(),
    resources,
    editable: true,
    today: '2026-03-09',
    onMove: (id, status) => moves.push([id, status]),
    onOpen() {},
  });
  const card = el.querySelector('[data-task-id="x"]');
  assert.equal(card.getAttribute('draggable'), 'true');
  const store = {};
  const start = new window.Event('dragstart', { bubbles: true });
  start.dataTransfer = { setData: (k, v) => (store[k] = v) };
  card.dispatchEvent(start);
  assert.equal(store['text/plain'], 'x');
  const drop = new window.Event('drop', { bubbles: true, cancelable: true });
  drop.dataTransfer = { getData: () => store['text/plain'] };
  el.querySelector('[data-status="done"]').dispatchEvent(drop);
  assert.deepEqual(moves, [['x', 'done']]);
});

test('Kanban : alternative clavier « Déplacer vers » ; lecture seule sans glisser ni liste', () => {
  const moves = [];
  const el = createKanbanBoard({
    board: board(),
    resources,
    editable: true,
    today: '2026-03-09',
    onMove: (id, status) => moves.push([id, status]),
    onOpen() {},
  });
  const select = el.querySelector('[data-task-id="x"] select');
  assert.match(select.getAttribute('aria-label'), /Déplacer « Tâche x »/);
  select.value = 'review';
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.deepEqual(moves, [['x', 'review']]);
  const ro = createKanbanBoard({ board: board(), resources, editable: false, today: '2026-03-09', onMove() {}, onOpen() {} });
  assert.equal(ro.querySelector('[draggable]'), null);
  assert.equal(ro.querySelector('select'), null);
});

test('Kanban : limite WIP dépassée signalée en texte', () => {
  const workflow = [
    { code: 'todo', label: 'À faire', category: 'todo' },
    { code: 'doing', label: 'En cours', category: 'active', wipLimit: 1 },
    { code: 'done', label: 'Fini', category: 'done' },
  ];
  const b = buildBoard({ tasks: [T('p', 1, { status: 'doing' }), T('q', 1, { status: 'doing' })], workflow });
  const el = createKanbanBoard({ board: b, resources, editable: true, today: '2026-03-09', onMove() {}, onOpen() {} });
  assert.match(el.querySelector('[data-status="doing"]').textContent, /limite de 1 dépassée/);
});

test('calendrier : grille du mois commençant le lundi', () => {
  const march = monthGrid('2026-03');
  assert.deepEqual([march.length, march[0][0], march.at(-1).at(-1)], [6, '2026-02-23', '2026-04-05']);
  assert.equal(monthGrid('2026-02').length, 5);
});

test('calendrier : échéances de tâches et jalons, retards en texte, navigation et clavier', () => {
  const opened = [];
  const view = createCalendarView({ tasks, milestones, today: '2026-03-09', month: '2026-03', onOpen: (item) => opened.push(item.id) });
  const cell = (day) => view.querySelector(`[data-day="${day}"]`);
  assert.match(cell('2026-03-04').textContent, /Tâche : Tâche a \(en retard\)/);
  assert.match(cell('2026-03-06').textContent, /Jalon : Jalon m/);
  assert.match(cell('2026-03-06').getAttribute('aria-label'), /2 échéance\(s\)/);
  assert.match(cell('2026-03-09').getAttribute('aria-label'), /aujourd’hui/);
  cell('2026-03-04').querySelector('button').click();
  assert.deepEqual(opened, ['a']);
  assert.equal(view.querySelectorAll('[tabindex="0"]').length, 1, 'un seul jour dans l’ordre de tabulation');
  cell('2026-03-09').focus();
  cell('2026-03-09').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(cell('2026-03-10').getAttribute('tabindex'), '0');
  view.querySelector('[data-action="next-month"]').click();
  assert.equal(view.month(), '2026-04');
  assert.match(view.querySelector('.calendar__title').textContent, /avril 2026/);
});
