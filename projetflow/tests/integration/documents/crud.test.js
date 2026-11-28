import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentsEnv } from '../../helpers/documents-env.js';

test('création, consultation et modification d’un brouillon : persisté dans documents.json, journalisé', async () => {
  const env = await documentsEnv();
  const doc = await env.mgr.service.create(env.input({ tags: ['gouvernance'], description: 'Cadre du projet' }));
  assert.match(doc.id, /^doc_/);
  assert.deepEqual([doc.status, doc.version, doc.isLatest, doc.confidentiality], ['draft', '1.0', true, 'internal']);
  assert.match(doc.code, /-DOC-001$/, 'code généré par projet');
  assert.equal(env.disk('documents.json').documents[0].title, 'Charte du projet');

  const updated = await env.mgr.service.update(doc.id, { title: 'Charte révisée', tags: ['gouvernance', 'lancement'] });
  assert.equal(updated.title, 'Charte révisée');
  assert.equal((await env.usr.service.get(doc.id)).title, 'Charte révisée', 'un Utilisateur consulte un document autorisé');

  const actions = env.sharedAudit().map((e) => e.action);
  assert.ok(actions.includes('document.create') && actions.includes('document.update'));
  const entry = env.sharedAudit().find((e) => e.action === 'document.update');
  assert.deepEqual([entry.objectId, entry.projectId], [doc.id, env.project.id]);
  assert.equal(env.disk('documents.json').schemaVersion, 2);
});

test('règles de création : titre, type, projet obligatoires ; liens http(s) uniquement ; code unique ; personnes connues', async () => {
  const env = await documentsEnv();
  await assert.rejects(env.mgr.service.create(env.input({ title: ' ' })), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.service.create(env.input({ type: 'inconnu' })), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.service.create(env.input({ projectId: 'prj_absent' })), env.rejects('E_NOT_FOUND'));
  await assert.rejects(
    env.mgr.service.create(env.input({ sourceType: 'url', sourceUrl: 'javascript:alert(1)' })),
    env.rejects('E_VALIDATION'),
  );
  await assert.rejects(env.mgr.service.create(env.input({ reviewers: ['res_inconnu'] })), env.rejects('E_VALIDATION'));
  const first = await env.mgr.service.create(env.input({ code: 'CODE-1' }));
  await assert.rejects(env.mgr.service.create(env.input({ code: 'code-1' })), env.rejects('E_VALIDATION'));
  assert.equal(env.disk('documents.json').documents.length, 1);
  assert.ok(first.id);
});

test('permissions : seul un Gestionnaire ou un Administrateur écrit ; seul l’Administrateur supprime', async () => {
  const env = await documentsEnv();
  await assert.rejects(env.usr.service.create(env.input()), env.rejects('E_FORBIDDEN'));
  const doc = await env.mgr.service.create(env.input());
  await assert.rejects(env.usr.service.update(doc.id, { title: 'X' }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.usr.service.addComment(doc.id, { text: 'Bonjour' }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.mgr.service.remove(doc.id, 'test'), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.usr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.usr.service.setConfidentiality(doc.id, 'restricted', 'x'), env.rejects('E_FORBIDDEN'));
  assert.ok(await env.adm.service.get(doc.id));
});

test('commentaires et fil de discussion', async () => {
  const env = await documentsEnv();
  const doc = await env.mgr.service.create(env.input());
  const first = await env.mgr.service.addComment(doc.id, { text: 'À relire' });
  await env.adm.service.addComment(doc.id, { text: 'Fait', parentId: first.comments[0].id });
  const read = await env.usr.service.get(doc.id);
  assert.deepEqual(
    read.comments.map((c) => [c.text, c.parentId]),
    [
      ['À relire', null],
      ['Fait', first.comments[0].id],
    ],
  );
  await assert.rejects(env.mgr.service.addComment(doc.id, { text: '  ' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.service.addComment(doc.id, { text: 'x', parentId: 'cmt_absent' }), env.rejects('E_VALIDATION'));
});

test('liste : recherche, filtres combinés, pagination, tri', async () => {
  const env = await documentsEnv();
  await env.mgr.service.create(env.input({ title: 'Charte Atlas', tags: ['gouvernance'], phase: 'initiation' }));
  await env.mgr.service.create(
    env.input({ title: 'Plan de communication', type: 'communication_plan', phase: 'execution', keywords: ['parties prenantes'] }),
  );
  await env.mgr.service.create(env.input({ title: 'Compte rendu', type: 'minutes', phase: 'execution', tags: ['gouvernance'] }));
  const titles = (r) => r.items.map((d) => d.title).sort();
  assert.deepEqual(titles(await env.usr.service.list({ text: 'atlas' })), ['Charte Atlas']);
  assert.deepEqual(titles(await env.usr.service.list({ text: 'prenantes' })), ['Plan de communication']);
  assert.deepEqual(titles(await env.usr.service.list({ filters: { tags: ['gouvernance'], phases: ['execution'] } })), ['Compte rendu']);
  const page = await env.usr.service.list({ sort: { key: 'title', direction: 'asc' } }, { page: 1, size: 2 });
  assert.deepEqual([page.items.length, page.total, page.hasMore], [2, 3, true]);
});

test('export des métadonnées en CSV (cellules neutralisées) et JSON, journalisé', async () => {
  const env = await documentsEnv();
  await env.mgr.service.create(env.input({ title: '=SOMME(A1)', tags: ['a', 'b'] }));
  const csv = await env.usr.service.exportMetadata('csv', {});
  assert.match(csv.filename, /^documents-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.ok(csv.text.startsWith('﻿'), 'UTF-8 avec BOM (Excel)');
  assert.match(csv.text, /'=SOMME\(A1\)/, 'injection de formule neutralisée');
  const json = await env.usr.service.exportMetadata('json', {});
  assert.equal(JSON.parse(json.text).documents.length, 1);
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.export'));
  await assert.rejects(env.usr.service.exportMetadata('xml', {}), env.rejects('E_VALIDATION'));
});

test('réglages : seul l’Administrateur les modifie ; types et catégories configurables', async () => {
  const env = await documentsEnv();
  assert.equal((await env.mgr.service.getSettings()).allowPublishWithoutValidation, false);
  await assert.rejects(env.mgr.service.saveSettings({ allowPublishWithoutValidation: true }), env.rejects('E_FORBIDDEN'));
  await env.adm.service.saveSettings({ types: [{ code: 'note', label: 'Note' }] });
  await env.mgr.service.create(env.input({ type: 'note' }));
  await assert.rejects(env.mgr.service.create(env.input({ type: 'charter' })), env.rejects('E_VALIDATION'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.settings.update'));
});

test('annuaire des écrans : projets visibles, personnes, réglages, identité (jamais les projets réservés pour un Utilisateur)', async () => {
  const env = await documentsEnv();
  const dir = await env.mgr.service.directory();
  assert.deepEqual(
    dir.projects.map((p) => p.id),
    [env.project.id],
  );
  assert.deepEqual(dir.people.map((p) => p.displayName).sort(), ['Alex Exemple', 'Sam Exemple']);
  assert.equal(dir.settings.types.length > 0, true);
  assert.equal(dir.me.role, 'manager');
  await env.mgr.projects.service.update(env.project.id, { visibility: 'managers' });
  assert.deepEqual((await env.usr.service.directory()).projects, []);
});

test('expiring : documents validés ou publiés dont l’expiration approche ou est dépassée, triés', async () => {
  const env = await documentsEnv();
  const today = new Date(env.now()).toISOString().slice(0, 10);
  const shift = (days) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const publish = async (extra) => {
    const doc = await env.mgr.service.create(env.input(extra));
    await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] });
    await env.adm.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.sponsor.id });
    await env.adm.reviews.validate(doc.id, { decision: 'approved' });
    await env.mgr.reviews.publish(doc.id);
    return doc;
  };
  const soon = await publish({ title: 'Bientôt', expiresAt: shift(10), validatorId: env.sponsor.id });
  const past = await publish({ title: 'Dépassé', expiresAt: shift(-3), validatorId: env.sponsor.id });
  await publish({ title: 'Loin', expiresAt: shift(200), validatorId: env.sponsor.id });
  await env.mgr.service.create(env.input({ title: 'Brouillon', expiresAt: shift(5) }));
  const list = await env.usr.service.expiring();
  assert.deepEqual(
    list.map((d) => d.id),
    [past.id, soon.id],
  );
});
