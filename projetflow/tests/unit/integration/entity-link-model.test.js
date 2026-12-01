import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ENTITY_TYPES,
  GROUP_OF,
  GROUPS,
  classifyLink,
  isEntityType,
  refsOf,
  routeOf,
  summarize,
  typeLabel,
} from '../../../src/modules/links/entity-link-model.js';

test('registre : douze types, chacun avec un groupe d’affichage sauf le projet', () => {
  assert.equal(ENTITY_TYPES.length, 12);
  assert.ok(isEntityType('risk') && !isEntityType('inconnu'));
  assert.equal(typeLabel('meeting'), 'Réunion');
  for (const t of ENTITY_TYPES.filter((x) => x.code !== 'project')) assert.ok(GROUPS.includes(GROUP_OF[t.code]), t.code);
});

test('itinéraires : chaque type s’ouvre sur sa page, l’objet est repéré par `focus` dans la page du projet', () => {
  const p = 'prj_1';
  assert.deepEqual(routeOf({ type: 'project', id: p, projectId: p }), { path: '/projets/prj_1', focus: null });
  assert.deepEqual(routeOf({ type: 'risk', id: 'rsk_1', projectId: p }), {
    path: '/projets/prj_1/gouvernance/risques',
    focus: 'risk:rsk_1',
  });
  assert.deepEqual(routeOf({ type: 'document', id: 'doc_1', projectId: p }), { path: '/documents/doc_1', focus: null });
  assert.equal(routeOf({ type: 'meeting', id: 'mtg_1', projectId: p }).path, '/communication/reunions/mtg_1');
  assert.equal(routeOf({ type: 'methodology', id: 'mth_1' }).path, '/methodes/mth_1');
  assert.equal(routeOf({ type: 'task', id: 'tsk_1', projectId: p }).path, '/projets/prj_1/planning/tableau');
});

test('références sortantes : lues dans les seuls champs d’identifiants de chaque propriétaire', () => {
  assert.deepEqual(refsOf('document', { linkedEntities: [{ type: 'risk', id: 'rsk_1' }] }), [{ type: 'risk', id: 'rsk_1' }]);
  assert.deepEqual(
    refsOf('meeting', {
      actions: [{ taskId: 'tsk_1' }, { taskId: null }],
      decisions: [{ decisionId: 'dec_1' }],
      linkedCommitteeId: 'mtg_9',
    }),
    [
      { type: 'task', id: 'tsk_1' },
      { type: 'decision', id: 'dec_1' },
      { type: 'committee', id: 'mtg_9' },
    ],
  );
  assert.deepEqual(refsOf('methodology', { linkedObjects: [{ kind: 'task', id: 'tsk_2', projectId: 'prj_1', label: 'copie ignorée' }] }), [
    { type: 'task', id: 'tsk_2', projectId: 'prj_1' },
  ]);
  assert.deepEqual(refsOf('weather', { projectId: 'prj_1' }), [{ type: 'project', id: 'prj_1' }]);
  assert.deepEqual(refsOf('task', { anything: 1 }), []);
});

test('classification : ok, supprimé ou manquant', () => {
  const index = new Map([
    ['risk:a', { deleted: false }],
    ['risk:b', { deleted: true }],
  ]);
  assert.equal(classifyLink(index, { type: 'risk', id: 'a' }), 'ok');
  assert.equal(classifyLink(index, { type: 'risk', id: 'b' }), 'deleted');
  assert.equal(classifyLink(index, { type: 'risk', id: 'zzz' }), 'missing');
});

test('résumé : libellé et route relus, état supprimé conservé', () => {
  const s = summarize('decision', { id: 'dec_1', label: 'Choisir', projectId: 'prj_1', status: 'pending', deleted: true });
  assert.equal(s.typeLabel, 'Décision');
  assert.equal(s.deleted, true);
  assert.equal(s.route.focus, 'decision:dec_1');
});
