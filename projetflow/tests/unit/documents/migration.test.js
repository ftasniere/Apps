import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateEnvelope } from '../../../src/data/migrations/index.js';
import { schemaVersionOf } from '../../../src/data/files.js';

test('documents : version cible 2, migration v1 → v2 sans perte (références créées par les modèles de projet)', () => {
  assert.equal(schemaVersionOf('documents'), 2);
  const v1 = {
    schemaVersion: 1,
    revision: 7,
    documents: [
      {
        id: 'doc_1',
        projectId: 'prj_1',
        title: 'Cahier des charges',
        type: 'spec',
        status: 'draft',
        fromTemplate: 'tpl_1',
        createdAt: '2026-01-05T08:00:00.000Z',
        createdBy: 'usr_1',
      },
      { id: 'doc_2', projectId: 'prj_1', title: 'Sans type' },
      { id: 'doc_3', projectId: 'prj_2', title: 'Autre projet' },
    ],
  };
  const copy = JSON.stringify(v1);
  const v2 = migrateEnvelope('documents', v1);
  assert.equal(JSON.stringify(v1), copy, 'entrée non modifiée');
  assert.deepEqual([v2.schemaVersion, v2.revision, v2.templates, v2.documentSettings], [2, 7, [], []]);
  const [a, b, c] = v2.documents;
  // Valeurs existantes conservées.
  assert.deepEqual(
    [a.title, a.type, a.status, a.fromTemplate, a.createdAt, a.createdBy],
    ['Cahier des charges', 'spec', 'draft', 'tpl_1', '2026-01-05T08:00:00.000Z', 'usr_1'],
  );
  // Valeurs par défaut du nouveau modèle.
  for (const d of v2.documents) {
    assert.deepEqual([d.version, d.isLatest, d.confidentiality, d.language], ['1.0', true, 'internal', 'fr']);
    for (const key of ['comments', 'reviews', 'versions', 'audit', 'linkedEntities', 'tags'])
      assert.deepEqual(d[key], [], `${d.id}.${key}`);
    assert.equal(d.status, d.status ?? 'draft');
    assert.ok(d.code, `${d.id} : un code est généré`);
  }
  assert.equal(b.type, 'other', 'type manquant → « autre »');
  assert.equal(b.status, 'draft');
  assert.deepEqual([a.code, b.code, c.code], ['DOC-001', 'DOC-002', 'DOC-001'], 'séquence par projet, dans l’ordre du fichier');
  assert.deepEqual(migrateEnvelope('documents', v2), v2, 'idempotente');
});

test('documents : un fichier plus récent est refusé ; une collection invalide n’est jamais masquée', () => {
  assert.throws(
    () => migrateEnvelope('documents', { schemaVersion: 3, documents: [] }),
    (e) => e.code === 'E_SCHEMA_NEWER',
  );
  assert.equal(migrateEnvelope('documents', { schemaVersion: 1, revision: 1, documents: 'oups' }).documents, 'oups');
});

test('ressources : version 2 (champ « compte »), données intactes', () => {
  assert.equal(schemaVersionOf('resources'), 2);
  const v1 = { schemaVersion: 1, revision: 3, resources: [{ id: 'res_1', displayName: 'Alex' }], skills: [], assignments: [] };
  const v2 = migrateEnvelope('resources', v1);
  assert.deepEqual([v2.schemaVersion, v2.revision, v2.resources], [2, 3, v1.resources]);
  assert.deepEqual(migrateEnvelope('resources', v2), v2);
});
