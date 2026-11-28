import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDocument } from '../../../src/modules/documents/document-validator.js';
import { newDocumentRecord } from '../../../src/modules/documents/document-model.js';

const ctx = {
  resourceIds: new Set(['res_A', 'res_B']),
  typeCodes: new Set(['charter', 'other']),
  categoryCodes: new Set(['management']),
  otherCodes: ['PRJ-DOC-001'],
};
const make = (extra = {}) =>
  newDocumentRecord(
    { projectId: 'prj_1', title: 'Charte', type: 'charter', code: 'PRJ-DOC-002', ...extra },
    { id: 'doc_1', now: '2026-03-01T10:00:00.000Z' },
  );

test('un document valide ne produit aucune erreur', () => {
  assert.deepEqual(validateDocument(make({ authorId: 'res_A', reviewers: ['res_B'] }), ctx), { valid: true, errors: {} });
});

test('titre, type, projet et statut sont obligatoires', () => {
  const { errors } = validateDocument({ ...make(), title: ' ', type: '', projectId: '', status: '' }, ctx);
  assert.deepEqual(Object.keys(errors).sort(), ['projectId', 'status', 'title', 'type']);
  assert.match(errors.title, /obligatoire/);
});

test('valeurs inconnues, personnes introuvables, dates et plafonds', () => {
  const { errors } = validateDocument(
    make({
      type: 'inconnu',
      category: 'x',
      status: 'zzz',
      confidentiality: 'secret',
      sourceType: 'ftp',
      authorId: 'res_Z',
      reviewers: ['res_B', 'res_Q'],
      validatorId: 'res_Z',
      expiresAt: '2026-13-45',
      retentionYears: -1,
      tags: Array.from({ length: 25 }, (_, i) => `t${i}`),
      title: 'x'.repeat(200),
    }),
    ctx,
  );
  for (const key of [
    'type',
    'category',
    'status',
    'confidentiality',
    'sourceType',
    'authorId',
    'reviewers',
    'validatorId',
    'expiresAt',
    'retentionYears',
    'tags',
    'title',
  ])
    assert.ok(errors[key], key);
});

test('code unique dans le projet', () => {
  assert.match(validateDocument(make({ code: 'prj-doc-001' }), ctx).errors.code, /déjà utilisé/);
});

test('liens : seul http ou https est accepté pour la source (aucun javascript:, data:, file:)', () => {
  for (const sourceUrl of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///c:/x', 'ftp://x/y'])
    assert.match(validateDocument(make({ sourceType: 'url', sourceUrl }), ctx).errors.sourceUrl, /http/, sourceUrl);
  assert.equal(
    validateDocument(make({ sourceType: 'sharepoint', sourceUrl: 'https://contoso.sharepoint.com/sites/x/doc.docx' }), ctx).errors
      .sourceUrl,
    undefined,
  );
});

test('liés : type connu, identifiant présent, pas de doublon', () => {
  const dup = make({
    linkedEntities: [
      { type: 'risk', id: 'rsk_1' },
      { type: 'risk', id: 'rsk_1' },
    ],
  });
  assert.match(validateDocument(dup, ctx).errors.linkedEntities, /doublon|déjà/i);
  assert.ok(validateDocument(make({ linkedEntities: [{ type: 'alien', id: 'x' }] }), ctx).errors.linkedEntities);
});

test('empreinte, taille et type MIME cohérents', () => {
  assert.ok(validateDocument(make({ checksum: 'md5:abc' }), ctx).errors.checksum);
  assert.ok(validateDocument(make({ fileSize: -5 }), ctx).errors.fileSize);
  assert.equal(
    validateDocument(make({ checksum: `sha256:${'a'.repeat(64)}`, fileSize: 1200, mimeType: 'application/pdf' }), ctx).valid,
    true,
  );
});
