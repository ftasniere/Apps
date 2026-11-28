import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeCriticalPath } from '../../../src/modules/planning/critical-path-service.js';
import { T, M, D, ISO, cal } from '../../helpers/planning-fixtures.js';

const START = D('2026-03-02'); // lundi
const run = (nodes, options = {}) => computeCriticalPath({ nodes, calendar: cal(options.holidays), projectStart: START, ...options });
const at = (r, id) => {
  const i = r.items.get(id);
  return { es: ISO(i.es), ef: ISO(i.ef), ls: ISO(i.ls), lf: ISO(i.lf), float: i.totalFloat, critical: i.critical };
};

// A(3) → B(2) et A → C(4) ; B et C → D(2)   [FS]
const classic = () => [
  T('a', 3),
  T('b', 2, { dependencies: [{ taskId: 'a' }] }),
  T('c', 4, { dependencies: [{ taskId: 'a' }] }),
  T('d', 2, { dependencies: [{ taskId: 'b' }, { taskId: 'c' }] }),
];

test('réseau classique : dates au plus tôt', () => {
  const r = run(classic());
  assert.deepEqual([at(r, 'a').es, at(r, 'a').ef], ['2026-03-02', '2026-03-04']);
  assert.deepEqual([at(r, 'b').es, at(r, 'b').ef], ['2026-03-05', '2026-03-06']);
  assert.deepEqual([at(r, 'c').es, at(r, 'c').ef], ['2026-03-05', '2026-03-10']);
  assert.deepEqual([at(r, 'd').es, at(r, 'd').ef], ['2026-03-11', '2026-03-12']);
  assert.equal(ISO(r.finish), '2026-03-12');
  assert.equal(r.durationDays, 9);
});

test('réseau classique : dates au plus tard, marges et chemin critique', () => {
  const r = run(classic());
  assert.deepEqual(at(r, 'b'), { es: '2026-03-05', ef: '2026-03-06', ls: '2026-03-09', lf: '2026-03-10', float: 2, critical: false });
  assert.deepEqual([at(r, 'a').float, at(r, 'c').float, at(r, 'd').float], [0, 0, 0]);
  assert.deepEqual(r.criticalIds, ['a', 'c', 'd']);
  assert.equal(r.items.get('b').critical, false);
});

test('les jours fériés allongent le chemin', () => {
  const r = run(classic(), { holidays: ['2026-03-04'] });
  assert.equal(ISO(r.items.get('a').ef), '2026-03-05');
  assert.equal(ISO(r.finish), '2026-03-13');
});

test('début-début avec décalage', () => {
  const r = run([T('x', 5), T('y', 3, { dependencies: [{ taskId: 'x', type: 'SS', lagDays: 2 }] })]);
  assert.deepEqual([at(r, 'y').es, at(r, 'y').ef], ['2026-03-04', '2026-03-06']);
  assert.deepEqual(r.criticalIds.sort(), ['x', 'y']);
});

test('fin-fin : la fin du successeur suit celle du prédécesseur', () => {
  const r = run([T('x', 4), T('y', 2, { dependencies: [{ taskId: 'x', type: 'FF' }] })]);
  assert.deepEqual([at(r, 'y').es, at(r, 'y').ef], ['2026-03-04', '2026-03-05']);
});

test('début-fin : la fin du successeur dépend du début du prédécesseur (borné par le début du projet)', () => {
  const r = run([T('p', 3), T('s', 2, { dependencies: [{ taskId: 'p', type: 'SF' }] })]);
  assert.deepEqual([at(r, 's').es, at(r, 's').ef], ['2026-03-02', '2026-03-03']);
});

test('décalage positif (attente) et négatif (avance) en jours ouvrés', () => {
  const wait = run([T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a', lagDays: 2 }] })]);
  assert.equal(at(wait, 'b').es, '2026-03-05');
  const lead = run([T('a', 1), T('b', 1, { dependencies: [{ taskId: 'a', lagDays: -1 }] })]);
  assert.equal(at(lead, 'b').es, '2026-03-02');
});

test('jalon : nœud de durée nulle, à la date de fin de la tâche précédente', () => {
  const r = run([T('a', 3), M('m', { dependencies: [{ taskId: 'a' }] }), T('t', 2, { dependencies: [{ taskId: 'm' }] })]);
  assert.equal(at(r, 'm').es, '2026-03-04');
  assert.equal(at(r, 'm').ef, '2026-03-04');
  assert.equal(at(r, 't').es, '2026-03-05');
  assert.deepEqual(r.criticalIds, ['a', 'm', 't']);
});

test('contraintes : début au plus tôt, début impératif', () => {
  const snet = run([T('a', 2, { constraint: { type: 'snet', date: '2026-03-16' } })]);
  assert.equal(at(snet, 'a').es, '2026-03-16');
  const mso = run([T('a', 2, { constraint: { type: 'mso', date: '2026-03-10' } })]);
  assert.deepEqual([at(mso, 'a').es, at(mso, 'a').ls, mso.items.get('a').fixed], ['2026-03-10', '2026-03-10', true]);
});

test('contrainte « fin au plus tard » impossible : marge négative, chemin critique', () => {
  const r = run([T('a', 3, { constraint: { type: 'fnlt', date: '2026-03-02' } })]);
  assert.deepEqual([at(r, 'a').lf, at(r, 'a').float, at(r, 'a').critical], ['2026-03-02', -2, true]);
});

test('tâche manuelle : ses dates enregistrées servent de point de départ', () => {
  const r = run([T('a', 2, { mode: 'manual', start: '2026-03-09' }), T('b', 1, { dependencies: [{ taskId: 'a' }] })]);
  assert.deepEqual([at(r, 'a').es, at(r, 'a').ef, at(r, 'b').es], ['2026-03-09', '2026-03-10', '2026-03-11']);
});

test('tâche isolée courte : grande marge, jamais critique', () => {
  const r = run([T('long', 10), T('small', 1)]);
  assert.equal(at(r, 'small').float, 9);
  assert.deepEqual(r.criticalIds, ['long']);
});

test('échéance imposée (deadline) : marges négatives si le calcul la dépasse', () => {
  const r = run([T('a', 5)], { deadline: D('2026-03-04') });
  assert.equal(r.items.get('a').totalFloat, -2);
  assert.equal(r.items.get('a').critical, true);
});

test('dépendance circulaire : calcul refusé avec le cycle', () => {
  const r = run([T('a', 1, { dependencies: [{ taskId: 'b' }] }), T('b', 1, { dependencies: [{ taskId: 'a' }] })]);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'cycle');
  assert.equal(r.error.cycle.length, 2);
});

test('réseau vide', () => {
  const r = run([]);
  assert.deepEqual([r.ok, r.criticalIds, r.finish, r.durationDays], [true, [], null, 0]);
});

test('performance : 2 000 tâches (réseau dense) calculées en moins d’une seconde', () => {
  const nodes = Array.from({ length: 2000 }, (_, i) =>
    T(`t${i}`, 1 + (i % 7), {
      dependencies: [
        ...(i >= 1 ? [{ taskId: `t${i - 1}` }] : []),
        ...(i >= 10 && i % 3 === 0 ? [{ taskId: `t${i - 10}`, type: 'SS', lagDays: 1 }] : []),
      ],
    }),
  );
  const started = performance.now();
  const r = run(nodes);
  const elapsed = performance.now() - started;
  assert.equal(r.ok, true);
  assert.equal(r.items.size, 2000);
  assert.ok(elapsed < 1000, `trop lent : ${elapsed.toFixed(0)} ms`);
});
