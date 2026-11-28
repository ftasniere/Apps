import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DOC_STATUSES,
  canAccessDocument,
  canTransition,
  compareVersions,
  diffVersions,
  effectiveStatus,
  expiresSoon,
  fingerprintOf,
  newDocumentRecord,
  nextVersion,
  snapshotOf,
} from '../../../src/modules/documents/document-model.js';

const doc = (extra = {}) =>
  newDocumentRecord(
    { projectId: 'prj_1', title: 'Charte', type: 'charter', ...extra },
    { id: 'doc_1', now: '2026-03-01T10:00:00.000Z', actorId: 'usr_1' },
  );

test('les huit statuts du cycle de vie existent, dont « supprimé »', () => {
  assert.deepEqual(
    DOC_STATUSES.map((s) => s.code),
    ['draft', 'in_review', 'to_validate', 'validated', 'published', 'obsolete', 'archived', 'deleted'],
  );
});

test('transitions : seules les étapes prévues sont autorisées', () => {
  assert.equal(canTransition('draft', 'in_review'), true);
  assert.equal(canTransition('draft', 'published'), false, 'pas de publication directe');
  assert.equal(canTransition('in_review', 'to_validate'), true);
  assert.equal(canTransition('validated', 'published'), true);
  assert.equal(canTransition('published', 'draft'), false, 'une version publiée ne se modifie pas : nouvelle version');
  assert.equal(canTransition('deleted', 'draft'), false);
});

test('un document validé ou publié expiré est AFFICHÉ obsolète, sans changer son statut stocké', () => {
  const published = doc({ status: 'published', expiresAt: '2026-05-01' });
  assert.equal(effectiveStatus(published, '2026-04-30'), 'published');
  assert.equal(effectiveStatus(published, '2026-05-02'), 'obsolete');
  assert.equal(published.status, 'published');
  assert.equal(effectiveStatus(doc({ status: 'draft', expiresAt: '2020-01-01' }), '2026-05-02'), 'draft');
  assert.equal(expiresSoon(published, '2026-04-15', 30), true);
  assert.equal(expiresSoon(published, '2026-02-01', 30), false);
});

test('confidentialité : public et interne pour tous, restreint aux Gestionnaires, confidentiel aux personnes impliquées et à l’Administrateur', () => {
  const levels = (level, extra = {}) => doc({ confidentiality: level, ...extra });
  for (const level of ['public', 'internal']) assert.equal(canAccessDocument(levels(level), { role: 'user' }), true, level);
  assert.equal(canAccessDocument(levels('restricted'), { role: 'user' }), false);
  assert.equal(canAccessDocument(levels('restricted'), { role: 'manager' }), true);
  const secret = levels('confidential', { authorId: 'res_A', reviewers: ['res_R'], distribution: { listIds: ['res_D'], history: [] } });
  assert.equal(canAccessDocument(secret, { role: 'user' }), false);
  assert.equal(canAccessDocument(secret, { role: 'manager', resourceId: 'res_X' }), false);
  for (const id of ['res_A', 'res_R', 'res_D']) assert.equal(canAccessDocument(secret, { role: 'manager', resourceId: id }), true, id);
  assert.equal(canAccessDocument(secret, { role: 'admin' }), true);
});

test('numéros de version : mineure, majeure, comparaison numérique (1.10 > 1.9)', () => {
  assert.equal(nextVersion('1.0'), '1.1');
  assert.equal(nextVersion('1.4', 'major'), '2.0');
  assert.ok(compareVersions('1.10', '1.9') > 0);
  assert.ok(compareVersions('2.0', '10.0') < 0);
});

test('instantané et comparaison de versions : seuls les champs modifiés sont listés', () => {
  const a = doc({ title: 'Charte', tags: ['a'], checksum: 'sha256:1' });
  const before = snapshotOf(a, { at: '2026-03-01T10:00:00.000Z', byId: 'usr_1', reason: 'initial' });
  const b = { ...a, version: '1.1', title: 'Charte du projet', tags: ['a', 'b'], checksum: 'sha256:1' };
  const after = snapshotOf(b, { at: '2026-03-02T10:00:00.000Z' });
  assert.deepEqual(
    diffVersions(before, after).map((d) => d.field),
    ['tags', 'title'],
  );
  assert.deepEqual(diffVersions(before, before), []);
  assert.equal(before.fields.comments, undefined, 'les commentaires ne font pas partie d’une version');
});

test('empreinte de signature : stable, liée à la version, au fichier et au texte', async () => {
  const a = doc({ checksum: 'sha256:abc' });
  const f1 = await fingerprintOf(a);
  assert.match(f1, /^sha256:[0-9a-f]{64}$/);
  assert.equal(await fingerprintOf({ ...a }), f1);
  assert.notEqual(await fingerprintOf({ ...a, version: '1.1' }), f1);
  assert.notEqual(await fingerprintOf({ ...a, checksum: 'sha256:def' }), f1);
});

test('un enregistrement neuf porte toutes les propriétés du modèle avec des valeurs par défaut sûres', () => {
  const d = doc();
  assert.deepEqual([d.status, d.version, d.isLatest, d.confidentiality, d.language], ['draft', '1.0', true, 'internal', 'fr']);
  for (const key of ['comments', 'reviews', 'versions', 'audit', 'linkedEntities', 'tags', 'keywords', 'contributors', 'reviewers'])
    assert.deepEqual(d[key], [], key);
  assert.deepEqual([d.lock, d.validation, d.checksum], [null, null, null]);
  assert.deepEqual(d.distribution, { listIds: [], history: [] });
});
