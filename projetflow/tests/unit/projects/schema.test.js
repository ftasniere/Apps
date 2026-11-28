import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STATUSES, PRIORITIES, HEALTH, PHASES, VISIBILITIES, codesOf } from '../../../src/modules/projects/project-model.js';
import { PROJECT_REQUIRED_FIELDS } from '../../../src/modules/projects/project-validator.js';

const schema = JSON.parse(await readFile(new URL('../../../src/data/schemas/projects.schema.json', import.meta.url), 'utf8'));
const project = schema.$defs.project;

test('le schéma JSON documente le même modèle que le validateur', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.deepEqual([...project.required].sort(), [...PROJECT_REQUIRED_FIELDS, 'id'].sort());
  assert.deepEqual(project.properties.status.enum, codesOf(STATUSES));
  assert.deepEqual(project.properties.priority.enum, codesOf(PRIORITIES));
  assert.deepEqual(project.properties.health.enum, codesOf(HEALTH));
  assert.deepEqual(project.properties.phase.enum, codesOf(PHASES));
  assert.deepEqual(project.properties.visibility.enum, codesOf(VISIBILITIES));
});

test('le schéma décrit l’enveloppe commune et les champs extensibles', () => {
  for (const key of ['schemaVersion', 'revision', 'updatedAt', 'updatedBy', 'contentHash']) assert.ok(schema.properties[key], key);
  assert.equal(project.properties.custom.type, 'object');
  assert.equal(project.properties.progress.maximum, 100);
  assert.equal(schema.$defs.money.properties.amountMinor.type, 'integer');
});
