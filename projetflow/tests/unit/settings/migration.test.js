import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateEnvelope, targetVersion } from '../../../src/data/migrations/index.js';
import { createEmptyEnvelope } from '../../../src/data/envelope.js';
import { SETTINGS_COLLECTIONS } from '../../../src/data/files.js';

const v1 = (extra = {}) => ({
  schemaVersion: 1,
  revision: 4,
  customFields: [{ id: 'cfd_1', key: 'cost_center', label: 'Centre', type: 'text', required: true, active: true, order: 0 }],
  workflows: [{ id: 'wfl_1', scope: 'task', statuses: [] }],
  holidays: [{ id: 'hol_1', date: '2026-05-01', label: 'Fête du travail' }],
  projectTemplates: [],
  governance: [{ id: 'matrix', alertLevel: 'high' }],
  ...extra,
});

test('settings : la version cible est 2 ; les autres fichiers restent en version 1', () => {
  assert.equal(targetVersion('settings'), 2);
  assert.equal(targetVersion('projects'), 1);
});

test('migration settings v1 → v2 : nouvelles collections ajoutées, données existantes intactes', () => {
  const migrated = migrateEnvelope('settings', v1());
  assert.equal(migrated.schemaVersion, 2);
  for (const name of SETTINGS_COLLECTIONS) assert.ok(Array.isArray(migrated[name]), name);
  assert.deepEqual(migrated.holidays, v1().holidays);
  assert.deepEqual(migrated.governance, v1().governance);
  assert.deepEqual(migrated.workflows, v1().workflows);
  assert.equal(migrated.revision, 4, 'la révision est celle du fichier : elle ne change qu’à l’écriture');
});

test('migration : les champs personnalisés existants deviennent des champs « projet » sans perdre leurs règles', () => {
  const [field] = migrateEnvelope('settings', v1()).customFields;
  assert.deepEqual([field.entity, field.key, field.required, field.type], ['project', 'cost_center', true, 'text']);
  assert.equal(field.id, 'cfd_1');
});

test('migration idempotente : appliquée deux fois, même résultat', () => {
  const once = migrateEnvelope('settings', v1());
  assert.deepEqual(migrateEnvelope('settings', once), once);
});

test('migration : l’entrée n’est jamais modifiée (copie)', () => {
  const input = v1();
  const snapshot = JSON.stringify(input);
  migrateEnvelope('settings', input);
  assert.equal(JSON.stringify(input), snapshot);
});

test('fichier sans migration nécessaire : retourné tel quel (même référence)', () => {
  const env = createEmptyEnvelope('projects');
  assert.equal(migrateEnvelope('projects', env), env);
});

test('fichier plus récent que l’application : refusé avec un message clair, jamais réécrit', () => {
  assert.throws(
    () => migrateEnvelope('settings', { ...v1(), schemaVersion: 3 }),
    (e) => e.code === 'E_SCHEMA_NEWER' && /mettre à jour l’application/i.test(e.userMessage),
  );
});

test('un nouveau fichier settings est créé directement en version 2', () => {
  assert.equal(createEmptyEnvelope('settings').schemaVersion, 2);
});
