import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeEnvelopes } from '../../../src/onedrive/conflict-resolver.js';

const env = (tasks, extra = {}) => ({ schemaVersion: 1, revision: 1, tasks, ...extra });
const T = (id, fields = {}) => ({ id, name: `Tâche ${id}`, progress: 0, ...fields });

test('modifications sur des entités différentes : fusion automatique', () => {
  const base = env([T('a'), T('b')]);
  const mine = env([T('a', { progress: 50 }), T('b')]);
  const theirs = env([T('a'), T('b', { name: 'Renommée' })]);
  const { merged, conflicts } = mergeEnvelopes(base, mine, theirs);
  assert.equal(conflicts.length, 0);
  assert.equal(merged.tasks.find((t) => t.id === 'a').progress, 50);
  assert.equal(merged.tasks.find((t) => t.id === 'b').name, 'Renommée');
});

test('champs différents de la même entité : fusion champ par champ', () => {
  const base = env([T('a')]);
  const { merged, conflicts } = mergeEnvelopes(base, env([T('a', { progress: 30 })]), env([T('a', { name: 'Autre' })]));
  assert.equal(conflicts.length, 0);
  assert.deepEqual(merged.tasks[0], T('a', { progress: 30, name: 'Autre' }));
});

test('même champ modifié des deux côtés : conflit signalé, rien n’est écrasé', () => {
  const base = env([T('a')]);
  const { conflicts, merged } = mergeEnvelopes(base, env([T('a', { progress: 30 })]), env([T('a', { progress: 70 })]));
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].path, 'tasks/a/progress');
  assert.deepEqual([conflicts[0].mine, conflicts[0].theirs, conflicts[0].base], [30, 70, 0]);
  assert.equal(merged, null);
});

test('ajouts concurrents : les deux sont conservés ; même id différent : conflit', () => {
  const base = env([]);
  const ok = mergeEnvelopes(base, env([T('m')]), env([T('t')]));
  assert.deepEqual(ok.merged.tasks.map((t) => t.id).sort(), ['m', 't']);
  const clash = mergeEnvelopes(base, env([T('x', { name: 'A' })]), env([T('x', { name: 'B' })]));
  assert.equal(clash.conflicts[0].path, 'tasks/x/name');
});

test('suppression d’un côté, modification de l’autre : conflit ; suppression seule : appliquée', () => {
  const base = env([T('a'), T('b')]);
  const del = mergeEnvelopes(base, env([T('b')]), env([T('a'), T('b')]));
  assert.deepEqual(
    del.merged.tasks.map((t) => t.id),
    ['b'],
  );
  const clash = mergeEnvelopes(base, env([T('b')]), env([T('a', { progress: 10 }), T('b')]));
  assert.equal(clash.conflicts[0].kind, 'delete-modify');
  assert.equal(clash.conflicts[0].path, 'tasks/a');
});

test('choix explicites : ma version, version distante, par conflit', () => {
  const base = env([T('a'), T('b')]);
  const mine = env([T('a', { progress: 30 }), T('b', { progress: 5 })]);
  const theirs = env([T('a', { progress: 70 }), T('b', { progress: 9 })]);
  const mineAll = mergeEnvelopes(base, mine, theirs, { choices: { '*': 'mine' } });
  assert.deepEqual(
    mineAll.merged.tasks.map((t) => t.progress),
    [30, 5],
  );
  const theirsAll = mergeEnvelopes(base, mine, theirs, { choices: { '*': 'theirs' } });
  assert.deepEqual(
    theirsAll.merged.tasks.map((t) => t.progress),
    [70, 9],
  );
  const mixed = mergeEnvelopes(base, mine, theirs, { choices: { 'tasks/a/progress': 'mine', 'tasks/b/progress': 'theirs' } });
  assert.deepEqual(
    mixed.merged.tasks.map((t) => t.progress),
    [30, 9],
  );
  const partial = mergeEnvelopes(base, mine, theirs, { choices: { 'tasks/a/progress': 'mine' } });
  assert.equal(partial.conflicts.length, 1);
  assert.equal(partial.merged, null);
});

test('suppression contre modification résolue par un choix', () => {
  const base = env([T('a')]);
  const choices = (c) => mergeEnvelopes(base, env([]), env([T('a', { progress: 10 })]), { choices: { 'tasks/a': c } });
  assert.deepEqual(choices('mine').merged.tasks, []);
  assert.equal(choices('theirs').merged.tasks[0].progress, 10);
});

test('valeurs non tabulaires et version de schéma différente', () => {
  const base = { schemaVersion: 1, revision: 1, title: 'A', tasks: [] };
  const r = mergeEnvelopes(base, { ...base, title: 'B' }, { ...base, tasks: [T('x')] });
  assert.equal(r.merged.title, 'B');
  assert.equal(r.merged.tasks.length, 1);
  const v = mergeEnvelopes(base, base, { ...base, schemaVersion: 2 });
  assert.equal(v.conflicts[0].path, 'schemaVersion');
});

test('base absente (premier enregistrement concurrent) : traité comme vide', () => {
  const r = mergeEnvelopes(null, env([T('m')]), env([T('t')]));
  assert.deepEqual(r.merged.tasks.map((t) => t.id).sort(), ['m', 't']);
});
