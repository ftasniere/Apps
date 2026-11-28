import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, validateCondition, OPERATORS } from '../../../src/modules/settings/conditions.js';

const values = {
  status: 'in_progress',
  budget: 5000,
  start: '2026-03-02',
  name: 'Refonte du portail',
  flag: true,
  empty: '',
  missing: undefined,
};
const ev = (cond) => evaluateCondition(cond, values);

test('aucune condition : toujours vrai', () => {
  assert.equal(evaluateCondition(undefined, values), true);
  assert.equal(evaluateCondition(null, values), true);
});

test('égalité et différence', () => {
  assert.equal(ev({ field: 'status', op: 'eq', value: 'in_progress' }), true);
  assert.equal(ev({ field: 'status', op: 'eq', value: 'closed' }), false);
  assert.equal(ev({ field: 'status', op: 'ne', value: 'closed' }), true);
  assert.equal(ev({ field: 'flag', op: 'eq', value: true }), true);
});

test('comparaisons numériques et de dates (sans confondre « 10 » et « 9 »)', () => {
  assert.equal(ev({ field: 'budget', op: 'gt', value: 4999 }), true);
  assert.equal(ev({ field: 'budget', op: 'gte', value: 5000 }), true);
  assert.equal(ev({ field: 'budget', op: 'lt', value: 5000 }), false);
  assert.equal(ev({ field: 'budget', op: 'lte', value: 5000 }), true);
  assert.equal(evaluateCondition({ field: 'n', op: 'gt', value: 9 }, { n: 10 }), true);
  assert.equal(ev({ field: 'start', op: 'lt', value: '2026-04-01' }), true);
  assert.equal(ev({ field: 'start', op: 'gte', value: '2026-03-02' }), true);
});

test('texte : contient (insensible à la casse et aux accents), appartient à une liste', () => {
  assert.equal(ev({ field: 'name', op: 'contains', value: 'PORTAIL' }), true);
  assert.equal(evaluateCondition({ field: 'n', op: 'contains', value: 'ete' }, { n: 'Été' }), true);
  assert.equal(ev({ field: 'status', op: 'in', value: ['idea', 'in_progress'] }), true);
  assert.equal(ev({ field: 'status', op: 'in', value: ['idea'] }), false);
});

test('vide / renseigné : undefined, null et chaîne vide sont « vides »', () => {
  assert.equal(ev({ field: 'empty', op: 'empty' }), true);
  assert.equal(ev({ field: 'missing', op: 'empty' }), true);
  assert.equal(ev({ field: 'unknown', op: 'empty' }), true);
  assert.equal(ev({ field: 'name', op: 'notEmpty' }), true);
  assert.equal(ev({ field: 'empty', op: 'notEmpty' }), false);
});

test('une comparaison avec une valeur absente est fausse (jamais d’erreur)', () => {
  assert.equal(ev({ field: 'missing', op: 'gt', value: 1 }), false);
  assert.equal(ev({ field: 'name', op: 'gt', value: 1 }), false);
});

test('combinaisons ET / OU, imbriquées', () => {
  const a = { field: 'status', op: 'eq', value: 'in_progress' };
  const b = { field: 'budget', op: 'gt', value: 10000 };
  assert.equal(ev({ all: [a, b] }), false);
  assert.equal(ev({ any: [a, b] }), true);
  assert.equal(ev({ all: [a, { any: [b, { field: 'flag', op: 'eq', value: true }] }] }), true);
  assert.equal(ev({ all: [] }), true, 'ET vide');
  assert.equal(ev({ any: [] }), false, 'OU vide');
});

test('validation : champ connu, opérateur, valeur attendue, profondeur', () => {
  const known = new Set(['status', 'budget']);
  assert.deepEqual(validateCondition({ field: 'status', op: 'eq', value: 'x' }, known), []);
  assert.match(validateCondition({ field: 'inconnu', op: 'eq', value: 'x' }, known)[0], /champ inconnu/i);
  assert.match(validateCondition({ field: 'status', op: 'pareil', value: 'x' }, known)[0], /opérateur/i);
  assert.match(validateCondition({ field: 'status', op: 'eq' }, known)[0], /valeur/i);
  assert.match(validateCondition({ field: 'status', op: 'in', value: 'pas une liste' }, known)[0], /liste/i);
  assert.deepEqual(validateCondition({ field: 'status', op: 'empty' }, known), [], 'pas de valeur pour « vide »');
  assert.deepEqual(validateCondition(undefined, known), []);
  assert.match(validateCondition({ foo: 1 }, known)[0], /condition/i);
  let deep = { field: 'status', op: 'empty' };
  for (let i = 0; i < 5; i += 1) deep = { all: [deep] };
  assert.match(validateCondition(deep, known)[0], /imbriquée/i);
  assert.ok(OPERATORS.length >= 10);
});
