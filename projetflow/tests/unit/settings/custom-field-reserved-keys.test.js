import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDefinition } from '../../../src/modules/settings/custom-field-rules.js';

const def = (key) => ({ id: 'cfd_1', entity: 'project', key, label: 'Test', type: 'text' });

test('R1 : les noms réservés du langage ne peuvent pas être la clé d’un champ personnalisé', () => {
  for (const key of ['constructor', 'prototype']) {
    assert.ok(validateDefinition(def(key), []).key, `clé « ${key} » : une erreur est attendue`);
  }
  assert.match(validateDefinition(def('constructor'), []).key, /réservé/i);
});

test('R1 : une clé ordinaire, même proche d’un nom réservé, reste acceptée', () => {
  for (const key of ['cost_center', 'constructeur', 'prototype_v2', 'to_string', 'tostring', 'valueof']) {
    assert.equal(validateDefinition(def(key), []).key, undefined, key);
  }
});
