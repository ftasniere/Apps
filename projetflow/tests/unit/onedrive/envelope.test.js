import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalize,
  computeContentHash,
  sealEnvelope,
  createEmptyEnvelope,
  parseEnvelope,
  serializeEnvelope,
} from '../../../src/data/envelope.js';
import { DATA_FILES, DOMAINS, fileNameOf } from '../../../src/data/files.js';

test('canonicalize : indépendant de l’ordre des clés', () => {
  assert.equal(canonicalize({ b: 1, a: { d: 2, c: [1, { z: 1, y: 2 }] } }), canonicalize({ a: { c: [1, { y: 2, z: 1 }], d: 2 }, b: 1 }));
});

test('registre : 20 fichiers JSON, un par domaine', () => {
  assert.equal(DOMAINS.length, 20);
  for (const d of [
    'app-settings',
    'users',
    'roles',
    'projects',
    'tasks',
    'risks',
    'resources',
    'documents',
    'decisions',
    'portfolio',
    'settings',
    'audit',
  ]) {
    assert.ok(DATA_FILES[d], d);
    assert.match(fileNameOf(d), /^[a-z-]+\.json$/);
  }
});

test('enveloppe vide : version de schéma et collections vides', () => {
  const env = createEmptyEnvelope('tasks', { now: 1_700_000_000_000 });
  assert.equal(env.schemaVersion, 1);
  assert.deepEqual(env.tasks, []);
  assert.deepEqual(env.milestones, []);
  assert.throws(() => createEmptyEnvelope('inconnu'), /inconnu/);
});

test('sealEnvelope : révision, horodatage, auteur, empreinte ; stable et sensible au contenu', async () => {
  const env = createEmptyEnvelope('risks', { now: 0 });
  const a = await sealEnvelope(env, { now: Date.parse('2026-03-02T09:00:00Z'), updatedBy: 'usr_A' });
  assert.equal(a.revision, 1);
  assert.equal(a.updatedAt, '2026-03-02T09:00:00.000Z');
  assert.equal(a.updatedBy, 'usr_A');
  assert.match(a.contentHash, /^sha256:[0-9a-f]{64}$/);
  const b = await sealEnvelope(a, { now: 5, updatedBy: 'usr_B' });
  assert.equal(b.revision, 2);
  assert.equal(b.contentHash, a.contentHash, 'les métadonnées ne changent pas l’empreinte');
  const c = await sealEnvelope({ ...b, risks: [{ id: 'rsk_1' }] }, { now: 5, updatedBy: 'usr_B' });
  assert.notEqual(c.contentHash, a.contentHash);
  assert.equal(await computeContentHash(c), c.contentHash);
});

test('parseEnvelope : refuse un JSON invalide sans jamais l’interpréter', () => {
  assert.throws(
    () => parseEnvelope('pas du json'),
    (e) => e.code === 'E_DATA_CORRUPT',
  );
  assert.throws(
    () => parseEnvelope('[1,2]'),
    (e) => e.code === 'E_DATA_CORRUPT',
  );
  assert.throws(
    () => parseEnvelope('{"a":1}'),
    (e) => e.code === 'E_DATA_CORRUPT',
  );
  const env = createEmptyEnvelope('users');
  assert.deepEqual(parseEnvelope(serializeEnvelope(env)), env);
});
