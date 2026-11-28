import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WORKFLOW, validateWorkflow, buildBoard, moveToStatus, filterTasks } from '../../../src/modules/planning/kanban-service.js';
import { T } from '../../helpers/planning-fixtures.js';

const tasks = [
  T('a', 2, { status: 'todo', assigneeId: 'res_1', priority: 'high', labels: ['api'], end: '2026-03-04' }),
  T('b', 2, { status: 'in_progress', assigneeId: 'res_2', priority: 'low', labels: ['ui'], parentId: 'ph1' }),
  T('c', 2, { status: 'in_progress', assigneeId: 'res_1', priority: 'high', labels: ['api', 'ui'] }),
  T('d', 2, { status: 'done', progress: 100 }),
  T('e', 2, { status: 'obsolete' }),
  { id: 'ph1', projectId: 'p', kind: 'phase', name: 'Phase' },
  T('f', 1, { status: 'todo', deletedAt: 'x' }),
];

test('colonnes issues du workflow, compteurs par colonne, phases et supprimées exclues', () => {
  const board = buildBoard({ tasks, workflow: DEFAULT_WORKFLOW });
  assert.deepEqual(
    board.columns.map((c) => [c.code, c.count]),
    [
      ['todo', 1],
      ['in_progress', 2],
      ['review', 0],
      ['done', 1],
    ],
  );
  assert.equal(board.columns[1].tasks.map((t) => t.id).join(), 'b,c');
});

test('statut inconnu : colonne « Statut inconnu » plutôt que tâche perdue', () => {
  const board = buildBoard({ tasks, workflow: DEFAULT_WORKFLOW });
  assert.deepEqual(
    board.unknown.map((t) => t.id),
    ['e'],
  );
});

test('colonnes configurables : un workflow personnalisé change le tableau', () => {
  const workflow = [
    { code: 'backlog', label: 'Backlog', category: 'todo' },
    { code: 'doing', label: 'En cours', category: 'active', wipLimit: 1 },
    { code: 'closed', label: 'Fini', category: 'done' },
  ];
  const board = buildBoard({ tasks: [T('x', 1, { status: 'doing' }), T('y', 1, { status: 'doing' })], workflow });
  assert.deepEqual(
    board.columns.map((c) => c.label),
    ['Backlog', 'En cours', 'Fini'],
  );
  assert.deepEqual([board.columns[1].count, board.columns[1].wipLimit, board.columns[1].overLimit], [2, 1, true]);
});

test('filtres : responsable, priorité, phase, étiquette, texte (cumulables)', () => {
  const ids = (f) => filterTasks(tasks, f).map((t) => t.id);
  assert.deepEqual(ids({ assigneeId: 'res_1' }), ['a', 'c']);
  assert.deepEqual(ids({ priority: 'high' }), ['a', 'c']);
  assert.deepEqual(ids({ phaseId: 'ph1' }), ['b']);
  assert.deepEqual(ids({ label: 'ui' }), ['b', 'c']);
  assert.deepEqual(ids({ text: 'tâche d' }), ['d']);
  assert.deepEqual(ids({ assigneeId: 'res_1', label: 'ui' }), ['c']);
  assert.equal(buildBoard({ tasks, workflow: DEFAULT_WORKFLOW, filters: { priority: 'high' } }).columns[1].count, 1);
});

test('déplacer une carte vers « Terminé » : avancement 100 % et date de fin réelle', () => {
  const { patch } = moveToStatus(T('a', 2, { status: 'in_progress', progress: 40, actualStart: '2026-03-02' }), 'done', DEFAULT_WORKFLOW, {
    today: '2026-03-10',
  });
  assert.deepEqual(patch, { status: 'done', progress: 100, actualEnd: '2026-03-10' });
});

test('déplacer vers une colonne active : date de début réelle renseignée une seule fois', () => {
  assert.deepEqual(moveToStatus(T('a', 2), 'in_progress', DEFAULT_WORKFLOW, { today: '2026-03-10' }).patch, {
    status: 'in_progress',
    actualStart: '2026-03-10',
  });
  assert.deepEqual(moveToStatus(T('a', 2, { actualStart: '2026-03-03' }), 'review', DEFAULT_WORKFLOW, { today: '2026-03-10' }).patch, {
    status: 'review',
  });
});

test('rouvrir une tâche terminée : la date de fin réelle est retirée', () => {
  const { patch } = moveToStatus(T('a', 2, { status: 'done', progress: 100, actualEnd: '2026-03-04' }), 'in_progress', DEFAULT_WORKFLOW, {
    today: '2026-03-10',
  });
  assert.deepEqual(patch, { status: 'in_progress', actualEnd: undefined });
});

test('statut inconnu refusé ; dépassement de la limite WIP signalé sans bloquer', () => {
  assert.throws(
    () => moveToStatus(T('a', 2), 'nimporte', DEFAULT_WORKFLOW, { today: '2026-03-10' }),
    (e) => e.code === 'E_VALIDATION',
  );
  const workflow = [
    { code: 'todo', label: 'À faire', category: 'todo' },
    { code: 'doing', label: 'En cours', category: 'active', wipLimit: 1 },
    { code: 'done', label: 'Fini', category: 'done' },
  ];
  const result = moveToStatus(T('a', 2), 'doing', workflow, { today: '2026-03-10', currentCounts: { doing: 1 } });
  assert.equal(result.wipExceeded, true);
});

test('validation du workflow : codes, catégories, doublons, bornes', () => {
  assert.deepEqual(validateWorkflow(DEFAULT_WORKFLOW), {});
  assert.ok(validateWorkflow([]).statuses);
  assert.ok(validateWorkflow([{ code: 'a', label: 'A', category: 'todo' }]).statuses, 'au moins une colonne « terminé »');
  assert.ok(
    validateWorkflow([
      { code: 'a', label: 'A', category: 'todo' },
      { code: 'a', label: 'B', category: 'done' },
    ]).statuses,
  );
  assert.ok(
    validateWorkflow([
      { code: 'A B', label: 'A', category: 'todo' },
      { code: 'z', label: 'Z', category: 'done' },
    ]).statuses,
  );
  assert.ok(
    validateWorkflow([
      { code: 'a', label: '', category: 'todo' },
      { code: 'z', label: 'Z', category: 'done' },
    ]).statuses,
  );
  assert.ok(
    validateWorkflow([
      { code: 'a', label: 'A', category: 'inconnue' },
      { code: 'z', label: 'Z', category: 'done' },
    ]).statuses,
  );
  assert.ok(
    validateWorkflow([
      { code: 'a', label: 'A', category: 'todo', wipLimit: 0 },
      { code: 'z', label: 'Z', category: 'done' },
    ]).statuses,
  );
});
