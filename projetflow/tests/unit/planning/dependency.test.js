import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDependencies, findCycle, wouldCreateCycle, buildGraph } from '../../../src/modules/planning/dependency-service.js';
import { T, M } from '../../helpers/planning-fixtures.js';

const codes = (r) => r.errors.map((e) => e.code);

test('un réseau sans anomalie est valide', () => {
  const nodes = [
    T('a', 2),
    T('b', 2, { dependencies: [{ taskId: 'a' }] }),
    M('m', { dependencies: [{ taskId: 'b', type: 'FF', lagDays: 1 }] }),
  ];
  assert.deepEqual(validateDependencies(nodes), { valid: true, errors: [] });
});

test('auto-dépendance, doublon, cible inexistante ou supprimée', () => {
  assert.deepEqual(codes(validateDependencies([T('a', 1, { dependencies: [{ taskId: 'a' }] })])), ['self']);
  assert.deepEqual(codes(validateDependencies([T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a' }, { taskId: 'a', type: 'SS' }] })])), [
    'duplicate',
  ]);
  assert.deepEqual(codes(validateDependencies([T('b', 1, { dependencies: [{ taskId: 'zzz' }] })])), ['missing']);
  assert.deepEqual(codes(validateDependencies([T('a', 1, { deletedAt: 'x' }), T('b', 1, { dependencies: [{ taskId: 'a' }] })])), [
    'deleted',
  ]);
});

test('dépendance vers un autre projet ou vers une phase refusée', () => {
  assert.deepEqual(codes(validateDependencies([T('a', 1, { projectId: 'autre' }), T('b', 1, { dependencies: [{ taskId: 'a' }] })])), [
    'cross-project',
  ]);
  assert.deepEqual(codes(validateDependencies([{ ...T('ph', 0), kind: 'phase' }, T('b', 1, { dependencies: [{ taskId: 'ph' }] })])), [
    'phase',
  ]);
});

test('type et décalage invalides', () => {
  assert.deepEqual(codes(validateDependencies([T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a', type: 'XX' }] })])), ['type']);
  assert.deepEqual(codes(validateDependencies([T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a', lagDays: 1.5 }] })])), ['lag']);
  assert.deepEqual(codes(validateDependencies([T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a', lagDays: 999 }] })])), ['lag']);
  assert.equal(
    validateDependencies([T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a', lagDays: -3 }] })]).valid,
    true,
    'décalage négatif (avance) autorisé',
  );
});

test('cycle simple, long et via un jalon : détecté avec son chemin lisible', () => {
  const nodes = [
    T('a', 1, { dependencies: [{ taskId: 'c' }] }),
    T('b', 1, { dependencies: [{ taskId: 'a' }] }),
    T('c', 1, { dependencies: [{ taskId: 'b' }] }),
  ];
  const result = validateDependencies(nodes);
  assert.deepEqual(codes(result), ['cycle']);
  assert.match(result.errors[0].message, /Tâche a → Tâche [bc] → Tâche [bc] → Tâche a|dépendance circulaire/i);
  assert.equal(result.errors[0].cycle.length, 3);
  assert.deepEqual([...findCycle(nodes)].sort(), ['a', 'b', 'c']);
  const withMilestone = [T('x', 1, { dependencies: [{ taskId: 'm' }] }), M('m', { dependencies: [{ taskId: 'x' }] })];
  assert.deepEqual(codes(validateDependencies(withMilestone)), ['cycle']);
});

test('aucun cycle : findCycle retourne null ; l’ordre topologique respecte les dépendances', () => {
  const nodes = [T('c', 1, { dependencies: [{ taskId: 'b' }] }), T('b', 1, { dependencies: [{ taskId: 'a' }] }), T('a', 1)];
  assert.equal(findCycle(nodes), null);
  const { order } = buildGraph(nodes);
  assert.ok(order.indexOf('a') < order.indexOf('b') && order.indexOf('b') < order.indexOf('c'));
});

test('chaîne de 20 000 tâches : aucun dépassement de pile', () => {
  const nodes = Array.from({ length: 20_000 }, (_, i) => T(`t${i}`, 1, { dependencies: i ? [{ taskId: `t${i - 1}` }] : [] }));
  assert.equal(findCycle(nodes), null);
  nodes[0].dependencies = [{ taskId: 't19999', type: 'FS', lagDays: 0 }];
  assert.equal(findCycle(nodes).length, 20_000);
});

test('wouldCreateCycle : prédit le cycle avant de créer la dépendance', () => {
  const nodes = [T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a' }] }), T('c', 1, { dependencies: [{ taskId: 'b' }] })];
  assert.equal(wouldCreateCycle(nodes, 'c', 'a'), true, 'a dépendrait de c, qui dépend de b, de a');
  assert.equal(wouldCreateCycle(nodes, 'a', 'c'), false);
  assert.equal(wouldCreateCycle(nodes, 'a', 'a'), true);
});
