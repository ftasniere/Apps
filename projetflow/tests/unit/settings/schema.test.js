import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SETTINGS_COLLECTIONS } from '../../../src/data/files.js';
import { createEmptyEnvelope } from '../../../src/data/envelope.js';
import { migrateEnvelope } from '../../../src/data/migrations/index.js';

const schema = JSON.parse(readFileSync(new URL('../../../src/data/schemas/settings.schema.json', import.meta.url), 'utf8'));

test('le schéma settings v2 décrit toutes les collections et la version cible', () => {
  assert.equal(schema.properties.schemaVersion.const, 2);
  for (const name of SETTINGS_COLLECTIONS) assert.ok(schema.properties[name], name);
  for (const key of ['schemaVersion', 'revision', 'updatedAt', 'updatedBy', 'contentHash']) assert.ok(schema.properties[key], key);
});

test('un fichier neuf et un fichier migré portent exactement les propriétés obligatoires du schéma', () => {
  const fresh = createEmptyEnvelope('settings');
  const migrated = migrateEnvelope('settings', {
    schemaVersion: 1,
    revision: 3,
    customFields: [],
    workflows: [],
    holidays: [],
    projectTemplates: [],
    governance: [],
  });
  for (const envelope of [fresh, migrated]) for (const required of schema.required) assert.ok(required in envelope, required);
});
