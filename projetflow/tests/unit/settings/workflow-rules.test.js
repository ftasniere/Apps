import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultLifecycle,
  validateLifecycle,
  findTransition,
  stageOf,
  evaluateTransition,
  diffLifecycles,
  PROJECT_STATUS_CODES,
} from '../../../src/modules/settings/workflow-rules.js';

const small = () => ({
  stages: [
    { code: 'conception', label: 'Conception' },
    { code: 'realisation', label: 'Réalisation' },
    { code: 'cloture', label: 'Clôture' },
  ],
  statuses: [
    { code: 'idea', label: 'Idée', stage: 'conception', initial: true },
    { code: 'doing', label: 'En cours', stage: 'realisation' },
    { code: 'done', label: 'Terminé', stage: 'cloture', final: true },
  ],
  transitions: [
    { id: 't1', from: 'idea', to: 'doing', roles: ['manager', 'admin'] },
    { id: 't2', from: 'doing', to: 'done', roles: ['manager', 'admin'], requireReason: true },
  ],
});

test('le cycle de vie recommandé reprend les 10 statuts de projet regroupés en 6 étapes, et il est valide', () => {
  const lc = defaultLifecycle();
  assert.deepEqual(
    lc.stages.map((s) => s.code),
    ['idea', 'study', 'validation', 'realisation', 'closure', 'archive'],
  );
  assert.deepEqual(lc.statuses.map((s) => s.code).sort(), [...PROJECT_STATUS_CODES].sort());
  assert.deepEqual(validateLifecycle(lc), []);
  assert.equal(stageOf(lc, 'in_progress').code, 'realisation');
  assert.equal(stageOf(lc, 'paused').code, 'realisation');
  assert.equal(stageOf(lc, 'cancelled').code, 'closure');
  assert.equal(stageOf(lc, 'inconnu'), undefined);
});

test('création d’un workflow valide', () => {
  assert.deepEqual(validateLifecycle(small()), []);
});

test('validation : statuts, étapes, étape de départ', () => {
  const bad = (mutate) => {
    const lc = small();
    mutate(lc);
    return validateLifecycle(lc).join(' | ');
  };
  assert.match(
    bad((l) => (l.statuses = [l.statuses[0]])),
    /au moins deux/i,
  );
  assert.match(
    bad((l) => (l.statuses[1].code = 'idea')),
    /en double|répét/i,
  );
  assert.match(
    bad((l) => (l.statuses[1].code = 'Mauvais Code')),
    /code/i,
  );
  assert.match(
    bad((l) => (l.statuses[1].label = '')),
    /libellé/i,
  );
  assert.match(
    bad((l) => (l.statuses[1].stage = 'fantome')),
    /étape inconnue/i,
  );
  assert.match(
    bad((l) => delete l.statuses[0].initial),
    /un seul statut initial/i,
  );
  assert.match(
    bad((l) => (l.statuses[1].initial = true)),
    /un seul statut initial/i,
  );
  assert.match(
    bad((l) => (l.stages = [])),
    /étape/i,
  );
});

test('validation : transitions (références, doublons, rôles, motif, approbation)', () => {
  const bad = (mutate) => {
    const lc = small();
    mutate(lc);
    return validateLifecycle(lc).join(' | ');
  };
  assert.match(
    bad((l) => (l.transitions[0].to = 'fantome')),
    /statut inconnu/i,
  );
  assert.match(
    bad((l) => (l.transitions[0].to = 'idea')),
    /vers lui-même/i,
  );
  assert.match(
    bad((l) => l.transitions.push({ id: 't3', from: 'idea', to: 'doing', roles: ['admin'] })),
    /en double/i,
  );
  assert.match(
    bad((l) => (l.transitions[0].roles = [])),
    /rôle/i,
  );
  assert.match(
    bad((l) => (l.transitions[0].roles = ['user'])),
    /rôle/i,
  );
  assert.match(
    bad((l) => (l.transitions[0].approval = { roles: [] })),
    /approbation/i,
  );
  assert.match(
    bad((l) => (l.transitions[0].approval = { roles: ['root'] })),
    /approbation/i,
  );
  assert.deepEqual(
    validateLifecycle({
      ...small(),
      transitions: small().transitions.map((t) => (t.id === 't1' ? { ...t, approval: { roles: ['admin'] } } : t)),
    }),
    [],
  );
});

test('validation : aucune étape inaccessible, aucune impasse', () => {
  const unreachable = small();
  unreachable.statuses.push({ code: 'island', label: 'Îlot', stage: 'cloture', final: true });
  assert.match(validateLifecycle(unreachable).join(' | '), /inaccessible.*island|island.*inaccessible/i);
  const deadEnd = small();
  deadEnd.transitions = [deadEnd.transitions[0]];
  deadEnd.statuses[2].final = false;
  assert.match(validateLifecycle(deadEnd).join(' | '), /impasse/i);
  const noFinal = small();
  noFinal.statuses[2].final = false;
  noFinal.transitions.push({ id: 't3', from: 'done', to: 'idea', roles: ['admin'] });
  assert.match(validateLifecycle(noFinal).join(' | '), /statut final/i);
});

test('transition valide / invalide', () => {
  const lc = small();
  assert.equal(findTransition(lc, 'idea', 'doing').id, 't1');
  assert.equal(findTransition(lc, 'idea', 'done'), undefined);
  assert.deepEqual(evaluateTransition(lc, { from: 'idea', to: 'doing', role: 'manager' }), {
    allowed: true,
    requiresReason: false,
    approval: null,
  });
  const invalid = evaluateTransition(lc, { from: 'idea', to: 'done', role: 'admin' });
  assert.deepEqual([invalid.allowed, invalid.code], [false, 'E_VALIDATION']);
  assert.match(invalid.message, /transition non autorisée/i);
  assert.deepEqual(evaluateTransition(lc, { from: 'idea', to: 'idea', role: 'manager' }), {
    allowed: true,
    requiresReason: false,
    approval: null,
    unchanged: true,
  });
});

test('transition : rôle non autorisé, motif obligatoire, approbation par rôle', () => {
  const lc = small();
  lc.transitions[0].roles = ['admin'];
  const forbidden = evaluateTransition(lc, { from: 'idea', to: 'doing', role: 'manager' });
  assert.deepEqual([forbidden.allowed, forbidden.code], [false, 'E_FORBIDDEN']);
  assert.equal(evaluateTransition(lc, { from: 'doing', to: 'done', role: 'manager' }).requiresReason, true);
  lc.transitions[1].approval = { roles: ['admin'] };
  assert.deepEqual(evaluateTransition(lc, { from: 'doing', to: 'done', role: 'manager' }).approval, { roles: ['admin'] });
  assert.equal(evaluateTransition(lc, { from: 'idea', to: 'doing', role: 'user' }).code, 'E_FORBIDDEN');
});

test('comparaison de deux cycles de vie (aperçu avant activation)', () => {
  const before = small();
  const after = small();
  after.transitions.push({ id: 't3', from: 'doing', to: 'idea', roles: ['admin'] });
  after.transitions[0].roles = ['admin'];
  after.statuses.push({ code: 'paused', label: 'En pause', stage: 'realisation' });
  const diff = diffLifecycles(before, after);
  assert.deepEqual(
    [diff.statusesAdded, diff.statusesRemoved, diff.transitionsAdded, diff.transitionsRemoved, diff.transitionsChanged],
    [['paused'], [], ['doing → idea'], [], ['idea → doing']],
  );
  assert.deepEqual(diffLifecycles(before, before), {
    statusesAdded: [],
    statusesRemoved: [],
    transitionsAdded: [],
    transitionsRemoved: [],
    transitionsChanged: [],
  });
});
