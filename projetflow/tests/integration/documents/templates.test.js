import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentsEnv } from '../../helpers/documents-env.js';
import { readStoredZip } from '../../../src/modules/documents/docx-writer.js';
import { sha256Bytes } from '../../../src/modules/documents/document-template-service.js';

const BODY =
  '# Charte de {{projet.nom}}\n\nSponsor : {{projet.sponsor}}\n\n## Risques\n{{#risques}}\n- {{titre}} ({{criticite}})\n{{/risques}}\n';
const decode = (bytes) => new TextDecoder().decode(bytes);
const folder = (env, ...names) => names.reduce((dir, n) => env.mockFs.getSubdirectory(dir, n), env.root);

test('modèles : création, modification, duplication, suppression, journal et droits', async () => {
  const env = await documentsEnv();
  const t = await env.mgr.templates.create({ name: 'Charte', type: 'charter', format: 'html', body: BODY });
  assert.equal(t.version, 1);
  const updated = await env.mgr.templates.update(t.id, { body: `${BODY}\nFin.` });
  assert.equal(updated.version, 2);
  const copy = await env.mgr.templates.duplicate(t.id);
  assert.match(copy.name, /copie/i);
  assert.notEqual(copy.id, t.id);
  assert.equal((await env.usr.templates.list()).length, 2, 'lecture ouverte à tous');
  await assert.rejects(env.usr.templates.create({ name: 'X', body: 'x' }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.usr.templates.update(t.id, { name: 'Y' }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.mgr.templates.create({ name: 'Mauvais', body: '{{inconnue}}' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.templates.create({ name: '', body: 'x' }), env.rejects('E_VALIDATION'));
  await env.mgr.templates.remove(copy.id);
  assert.equal((await env.mgr.templates.list()).length, 1);
  const actions = env.sharedAudit().map((e) => e.action);
  for (const a of ['document.template.create', 'document.template.update', 'document.template.duplicate', 'document.template.delete'])
    assert.ok(actions.includes(a), a);
  await assert.rejects(env.mgr.templates.get('absent'), env.rejects('E_NOT_FOUND'));
});

test('modèles standards : les 10 types sont importés une seule fois et tous valides', async () => {
  const env = await documentsEnv();
  const first = await env.mgr.templates.seedStandard();
  assert.equal(first.created, 10);
  assert.equal((await env.mgr.templates.seedStandard()).created, 0, 'idempotent');
  const list = await env.mgr.templates.list();
  assert.equal(list.length, 10);
  for (const t of list) {
    const preview = await env.mgr.templates.preview(t.id, { projectId: env.project.id });
    assert.deepEqual(preview.problems, [], t.name);
    assert.ok(preview.text.length > 20);
  }
  await assert.rejects(env.usr.templates.seedStandard(), env.rejects('E_FORBIDDEN'));
});

test('aperçu : variables remplacées, valeurs traitées comme du texte', async () => {
  const env = await documentsEnv();
  await env.mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: '<img src=x onerror=alert(1)>',
    probability: 3,
    impact: 4,
    ownerId: env.manager.id,
  });
  const t = await env.mgr.templates.create({ name: 'Charte', type: 'charter', format: 'html', body: BODY });
  const preview = await env.mgr.templates.preview(t.id, { projectId: env.project.id });
  assert.match(preview.text, /Charte de Refonte du portail interne/);
  assert.match(preview.text, /<img src=x onerror=alert\(1\)>/, 'texte brut conservé dans l’aperçu texte');
  assert.ok(preview.blocks.some((b) => b.type === 'li'));
  const draft = await env.mgr.templates.preview({ body: 'Projet {{projet.code}}' }, { projectId: env.project.id });
  assert.match(draft.text, /PRJ-2026-001/);
  assert.ok((await env.mgr.templates.preview({ body: '{{x}}' }, { projectId: env.project.id })).problems.length > 0);
});

for (const format of ['html', 'markdown', 'docx']) {
  test(`génération ${format} : fichier enregistré dans OneDrive, document créé en brouillon, métadonnées et journal`, async () => {
    const env = await documentsEnv();
    await env.mgr.governance.risks.create(env.project.id, {
      kind: 'risk',
      title: 'Fournisseur <b>défaillant</b>',
      probability: 3,
      impact: 4,
      ownerId: env.manager.id,
    });
    const t = await env.mgr.templates.create({ name: 'Charte', type: 'charter', format, body: BODY });
    const { document: doc, file } = await env.mgr.templates.generate(t.id, { projectId: env.project.id, title: 'Charte v1' });
    assert.equal(doc.status, 'draft');
    assert.equal(doc.sourceType, 'onedrive');
    assert.equal(doc.type, 'charter');
    assert.equal(doc.fromTemplate, t.id);
    assert.equal(doc.sourcePath, file.path);
    assert.match(file.path, /^documents\/PRJ-2026-001\/.+\.(html|md|docx)$/);
    const dir = folder(env, 'documents', 'PRJ-2026-001');
    const bytes = env.mockFs.getFileBytes(dir, file.name) ?? new TextEncoder().encode(env.mockFs.getFileText(dir, file.name));
    assert.equal(doc.fileSize, bytes.length);
    assert.equal(doc.checksum, await sha256Bytes(bytes));
    assert.ok(doc.mimeType);
    assert.ok(doc.indexedText.includes('Refonte du portail interne'));
    if (format === 'docx') {
      const xml = decode(readStoredZip(bytes)['word/document.xml']);
      assert.match(xml, /Refonte du portail interne/);
      assert.ok(!xml.includes('<b>défaillant'), 'balises échappées');
    }
    if (format === 'html') {
      const html = decode(bytes);
      assert.ok(!html.includes('<b>défaillant'));
      assert.match(html, /&lt;b&gt;d/);
      assert.match(html, /Content-Security-Policy/);
    }
    assert.ok(env.sharedAudit().some((e) => e.action === 'document.generate'));
    // Jamais d'écrasement.
    const again = await env.mgr.templates.generate(t.id, { projectId: env.project.id, title: 'Charte v1' });
    assert.notEqual(again.file.path, file.path);
    const after = env.mockFs.getFileBytes(dir, file.name) ?? new TextEncoder().encode(env.mockFs.getFileText(dir, file.name));
    assert.deepEqual([...after], [...bytes], 'le premier fichier est intact');
  });
}

test('génération : droits, modèle absent, projet réservé, dossier en lecture seule', async () => {
  const env = await documentsEnv();
  const t = await env.mgr.templates.create({ name: 'Charte', type: 'charter', format: 'markdown', body: BODY });
  await assert.rejects(env.usr.templates.generate(t.id, { projectId: env.project.id }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.mgr.templates.generate('absent', { projectId: env.project.id }), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.mgr.templates.generate(t.id, { projectId: 'prj_absent' }), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.mgr.templates.generate(t.id, { projectId: env.project.id, format: 'pdf' }), env.rejects('E_VALIDATION'));
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(
    env.mgr.templates.generate(t.id, { projectId: env.project.id }),
    (e) => e.code === 'E_FS_READONLY' || e.code === 'E_READONLY',
  );
  assert.equal(
    (await env.adm.service.list({}, { page: 1, size: 50 })).items.length,
    0,
    'aucun document créé si le fichier ne peut être écrit',
  );
});
