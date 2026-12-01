import { test } from 'node:test';
import assert from 'node:assert/strict';
import { methodologyEnv, publishedCard, validatedCard } from '../../helpers/methodology-env.js';

test('workflow : brouillon → revue → à valider → validée → publiée, avec notifications et journal', async () => {
  const env = await methodologyEnv();
  const card = await env.mmgr.cards.create(env.card());
  await assert.rejects(env.mmgr.reviews.requestReview(card.id, { reviewerIds: [] }), env.rejects('E_VALIDATION'), 'au moins un relecteur');
  await assert.rejects(env.mmgr.reviews.requestReview(card.id, { reviewerIds: ['res_fantome'] }), env.rejects('E_VALIDATION'));
  await assert.rejects(
    env.mmgr.reviews.publish(card.id),
    (e) => e.code === 'E_VALIDATION' && /qu’après validation/.test(e.message),
    'jamais de publication directe',
  );
  const asked = await env.mmgr.reviews.requestReview(card.id, {
    reviewerIds: [env.manager.id, env.sponsor.id],
    validatorId: env.sponsor.id,
    message: 'Merci de relire',
  });
  assert.equal(asked.status, 'in_review');
  assert.deepEqual(
    asked.reviews.map((r) => [r.reviewerId, r.status]),
    [
      [env.manager.id, 'pending'],
      [env.sponsor.id, 'pending'],
    ],
  );
  await assert.rejects(env.mmgr.cards.update(card.id, { title: 'Pendant la revue' }), env.rejects('E_VALIDATION'));
  const half = await env.madm.reviews.respond(card.id, { decision: 'accepted', reviewerId: env.manager.id });
  assert.equal(half.status, 'in_review', 'un relecteur manque encore');
  const toValidate = await env.madm.reviews.respond(card.id, { decision: 'accepted', reviewerId: env.sponsor.id, comment: 'RAS' });
  assert.equal(toValidate.status, 'to_validate');
  await assert.rejects(env.madm.reviews.validate(card.id, { decision: 'rejected' }), env.rejects('E_VALIDATION'), 'refus sans commentaire');
  const validated = await env.madm.reviews.validate(card.id, { decision: 'approved', comment: 'Conforme' });
  assert.deepEqual([validated.status, validated.validation.decision, Boolean(validated.validatedAt)], ['validated', 'approved', true]);
  const published = await env.mmgr.reviews.publish(card.id, { note: 'Première publication' });
  assert.equal(published.status, 'published');
  assert.ok(published.publishedAt);
  assert.equal(published.reviewDueAt.slice(0, 4), String(Number(published.publishedAt.slice(0, 4)) + 1), 'revue dans 12 mois par défaut');
  const actions = env.sharedAudit().map((e) => e.action);
  for (const a of ['methodology.review.request', 'methodology.review.respond', 'methodology.validate', 'methodology.publish'])
    assert.ok(actions.includes(a), a);
});

test('revue : refus ou « à compléter » ⇒ retour au brouillon avec commentaire ; réponse hors revue ou en double refusée', async () => {
  const env = await methodologyEnv();
  const card = await env.mmgr.cards.create(env.card());
  await assert.rejects(env.madm.reviews.respond(card.id, { decision: 'accepted' }), env.rejects('E_VALIDATION'), 'pas en revue');
  await env.mmgr.reviews.requestReview(card.id, { reviewerIds: [env.manager.id] });
  await assert.rejects(
    env.madm.reviews.respond(card.id, { decision: 'needs_changes', reviewerId: env.manager.id }),
    env.rejects('E_VALIDATION'),
    'commentaire obligatoire',
  );
  await assert.rejects(
    env.madm.reviews.respond(card.id, { decision: 'peut-être', reviewerId: env.manager.id }),
    env.rejects('E_VALIDATION'),
  );
  const back = await env.madm.reviews.respond(card.id, {
    decision: 'needs_changes',
    reviewerId: env.manager.id,
    comment: 'Préciser les étapes',
  });
  assert.equal(back.status, 'draft');
  assert.equal(back.reviews[0].comment, 'Préciser les étapes');
  await env.mmgr.reviews.requestReview(card.id, { reviewerIds: [env.manager.id] });
  await env.madm.reviews.respond(card.id, { decision: 'accepted', reviewerId: env.manager.id });
  await assert.rejects(
    env.madm.reviews.respond(card.id, { decision: 'accepted', reviewerId: env.manager.id }),
    env.rejects('E_VALIDATION'),
    'déjà répondu',
  );
  const rejected = await env.madm.reviews.validate(card.id, { decision: 'rejected', comment: 'Trop court' });
  assert.deepEqual([rejected.status, rejected.validation.decision], ['draft', 'rejected']);
});

test('compte lié : seule la personne désignée (ou un Administrateur) répond ou valide', async () => {
  const env = await methodologyEnv();
  await env.admin.service.linkResourceAccount(env.sponsor.id, 'sponsor.exemple');
  const card = await env.mmgr.cards.create(env.card());
  await env.mmgr.reviews.requestReview(card.id, { reviewerIds: [env.sponsor.id], validatorId: env.sponsor.id });
  await assert.rejects(env.mmgr.reviews.respond(card.id, { decision: 'accepted', reviewerId: env.sponsor.id }), env.rejects('E_FORBIDDEN'));
  await env.madm.reviews.respond(card.id, { decision: 'accepted', reviewerId: env.sponsor.id });
  await assert.rejects(env.mmgr.reviews.validate(card.id, { decision: 'approved' }), env.rejects('E_FORBIDDEN'));
  assert.equal((await env.madm.reviews.validate(card.id, { decision: 'approved' })).status, 'validated');
});

test('dérogation de publication : désactivée par défaut ; activée, motif obligatoire et journalisé', async () => {
  const env = await methodologyEnv();
  const card = await env.mmgr.cards.create(env.card());
  await assert.rejects(
    env.mmgr.reviews.publish(card.id, { waiverReason: 'Urgent' }),
    (e) => /qu’après validation/.test(e.message),
    'dérogation non autorisée',
  );
  await env.madm.cards.saveSettings({ allowPublishWithoutValidation: true });
  await assert.rejects(env.mmgr.reviews.publish(card.id), (e) => e.code === 'E_VALIDATION' && /motif de dérogation/.test(e.message));
  const published = await env.mmgr.reviews.publish(card.id, { waiverReason: 'Besoin du comité demain' });
  assert.deepEqual([published.status, published.validation.waiver], ['published', true]);
  assert.equal(env.sharedAudit().find((e) => e.action === 'methodology.publish').reason, 'Besoin du comité demain');
});

test('dépublication : motif obligatoire, nouvelle version en brouillon, l’ancienne reste dans l’historique', async () => {
  const env = await methodologyEnv();
  const published = await publishedCard(env);
  await assert.rejects(env.mmgr.reviews.unpublish(published.id, {}), env.rejects('E_VALIDATION'));
  const draft = await env.mmgr.reviews.unpublish(published.id, { reason: 'Erreur dans l’étape 2' });
  assert.deepEqual([draft.status, draft.version, draft.publishedAt], ['draft', '1.1', null]);
  const history = await env.mmgr.versions.history(published.id);
  assert.deepEqual(
    history.map((h) => [h.version, h.current]),
    [
      ['1.1', true],
      ['1.0', false],
    ],
  );
  await assert.rejects(env.mmgr.reviews.unpublish(published.id, { reason: 'x' }), env.rejects('E_VALIDATION'), 'plus publiée');
});

test('versions : nouvelle version (motif obligatoire), historique, comparaison, restauration non destructive', async () => {
  const env = await methodologyEnv();
  const published = await publishedCard(env, { keywords: ['risque'] });
  await assert.rejects(env.mmgr.versions.createVersion(published.id, {}), env.rejects('E_VALIDATION'), 'motif obligatoire');
  const draft = await env.mmgr.versions.createVersion(published.id, { reason: 'Ajout d’un mot-clé' });
  assert.deepEqual([draft.status, draft.version, draft.validation], ['draft', '1.1', null]);
  await assert.rejects(
    env.mmgr.versions.createVersion(published.id, { reason: 'encore' }),
    env.rejects('E_VALIDATION'),
    'un brouillon ne se versionne pas',
  );
  await env.mmgr.cards.update(published.id, { keywords: ['risque', 'menace'], title: 'Registre des risques (révisé)' });
  const diff = await env.mmgr.versions.compare(published.id, '1.0', '1.1');
  assert.deepEqual(diff.map((d) => d.field).sort(), ['keywords', 'title']);
  await env.mmgr.reviews.requestReview(published.id, { reviewerIds: [env.manager.id], validatorId: env.sponsor.id });
  await env.madm.reviews.respond(published.id, { decision: 'accepted', reviewerId: env.manager.id });
  await env.madm.reviews.validate(published.id, { decision: 'approved' });
  await env.mmgr.reviews.publish(published.id);
  const restored = await env.mmgr.versions.restore(published.id, '1.0', { reason: 'Retour à la version initiale' });
  assert.deepEqual(
    [restored.version, restored.status, restored.keywords, restored.title],
    ['1.2', 'draft', ['risque'], 'Registre des risques'],
  );
  assert.deepEqual(
    (await env.mmgr.versions.history(published.id)).map((h) => h.version),
    ['1.2', '1.1', '1.0'],
    'rien n’est écrasé',
  );
  await assert.rejects(env.mmgr.versions.restore(published.id, '9.9', { reason: 'x' }), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.mmgr.versions.restore(published.id, '1.0', {}), env.rejects('E_VALIDATION'));
  await assert.rejects(env.musr.versions.createVersion(published.id, { reason: 'x' }), env.rejects('E_FORBIDDEN'));
  const actions = env.sharedAudit().map((e) => e.action);
  assert.ok(actions.includes('methodology.version') && actions.includes('methodology.restore'));
});

test('actions groupées : archivage, changement de catégorie, publication ; refus rapportés sans bloquer les autres', async () => {
  const env = await methodologyEnv();
  const a = await env.mmgr.cards.create(env.card({ title: 'A' }));
  const b = await env.mmgr.cards.create(env.card({ title: 'B' }));
  const ready = await validatedCard(env, { title: 'C' });
  const recategorized = await env.mmgr.cards.bulk([a.id, b.id, 'mth_absent'], 'category', { category: 'quality' });
  assert.deepEqual(recategorized.done.sort(), [a.id, b.id].sort());
  assert.equal(recategorized.failed[0].id, 'mth_absent');
  assert.equal((await env.mmgr.cards.get(a.id)).category, 'quality');
  assert.equal((await env.mmgr.cards.bulk([a.id], 'category', { category: 'inconnue' })).failed.length, 1);
  const published = await env.mmgr.cards.bulk([ready.id, a.id], 'publish');
  assert.deepEqual(
    [published.done, published.failed.map((f) => f.id)],
    [[ready.id], [a.id]],
    'la fiche non validée est refusée, l’autre publiée',
  );
  const archived = await env.mmgr.cards.bulk([b.id, ready.id], 'archive', { reason: 'Nettoyage' });
  assert.equal(archived.done.length, 2);
  assert.equal((await env.mmgr.cards.bulk([a.id], 'détruire')).failed.length, 1);
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.bulk'));
});

test('taxonomie : valeurs par défaut, modification par l’Administrateur, désactivation d’un code utilisé, suppression refusée si utilisé', async () => {
  const env = await methodologyEnv();
  const initial = await env.musr.taxonomy.get();
  assert.equal(initial.lists.phases.length, 7);
  assert.equal(initial.lists.categories.length, 12);
  assert.equal(initial.lists.types.length, 8);
  assert.deepEqual(initial.phaseMapping.start, ['framing', 'launch']);
  await env.mmgr.cards.create(env.card());
  const categories = initial.lists.categories;
  await assert.rejects(
    env.madm.taxonomy.saveList(
      'categories',
      categories.filter((c) => c.code !== 'risks'),
    ),
    (e) => e.code === 'E_VALIDATION' && /Impossible de supprimer « Risques »/.test(e.message),
  );
  const disabled = await env.madm.taxonomy.saveList(
    'categories',
    categories.map((c) => (c.code === 'risks' ? { ...c, active: false } : c)),
  );
  assert.equal(disabled.find((c) => c.code === 'risks').active, false);
  assert.equal(
    (await env.mmgr.cards.create(env.card({ title: 'Reste valide' }))).category,
    'risks',
    'valeur désactivée : les fiches existantes restent valides',
  );
  const added = await env.madm.taxonomy.saveList('tools', [{ code: 'excel', label: 'Tableur' }]);
  assert.deepEqual(added, [{ code: 'excel', label: 'Tableur', active: true }]);
  assert.equal((await env.mmgr.cards.create(env.card({ title: 'Avec outil', tools: ['excel'] }))).tools[0], 'excel');
  await assert.rejects(env.mmgr.cards.create(env.card({ title: 'Outil inconnu', tools: ['word'] })), env.rejects('E_VALIDATION'));
  await assert.rejects(env.madm.taxonomy.saveList('phases', [{ code: 'Mauvais Code', label: 'x' }]), env.rejects('E_VALIDATION'));
  const mapped = await env.madm.taxonomy.saveMap('phaseMapping', { start: ['framing'], initiation: ['planning', 'launch'] });
  assert.deepEqual(mapped.initiation, ['planning', 'launch']);
  await assert.rejects(env.madm.taxonomy.saveMap('phaseMapping', { start: ['inconnue'] }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.madm.taxonomy.saveMap('phaseMapping', { weekend: ['framing'] }), env.rejects('E_VALIDATION'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.taxonomy.update'));
});

test('export et import : contenu seulement, import en brouillon avec rapport, codes renumérotés, fichier piégé refusé', async () => {
  const env = await methodologyEnv();
  const published = await publishedCard(env, { title: 'À exporter' });
  await env.mmgr.cards.addComment(published.id, { text: 'Commentaire privé' });
  const out = await env.mmgr.cards.exportLibrary();
  const data = JSON.parse(out.text);
  assert.deepEqual([data.format, data.version, out.count, data.cards[0].title], ['projetflow-methodology', 1, 1, 'À exporter']);
  for (const key of ['audit', 'comments', 'reviews', 'lock', 'usageStats', 'versions'])
    assert.equal(key in data.cards[0], false, `${key} absent de l’export`);
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.export'));
  const other = await methodologyEnv();
  const preview = await other.madm.cards.importLibrary(out.text, { dryRun: true });
  assert.deepEqual([preview.total, preview.valid.length, preview.invalid.length, preview.imported], [1, 1, 0, 0]);
  assert.equal(other.disk('methodology.json').cards.length, 0, 'aperçu : rien d’écrit');
  const done = await other.madm.cards.importLibrary(out.text, { dryRun: false });
  assert.equal(done.imported, 1);
  const [imported] = (await other.mmgr.cards.list({})).items;
  assert.deepEqual([imported.status, imported.version, imported.title], ['draft', '1.0', 'À exporter']);
  const again = await other.madm.cards.importLibrary(out.text, { dryRun: false });
  assert.equal(again.imported, 1);
  assert.deepEqual(
    (await other.mmgr.cards.list({}, { page: 1, size: 10 })).items.map((c) => c.code).sort(),
    ['FM-001', 'FM-002'],
    'code déjà pris : renuméroté',
  );
  const bad = JSON.parse(out.text);
  bad.cards.push(
    { title: 'Mauvaise phase', phase: 'weekend', category: 'risks', type: 'method' },
    { title: '', phase: 'planning', category: 'risks', type: 'method' },
  );
  const report = await other.madm.cards.importLibrary(JSON.stringify(bad), { dryRun: true });
  assert.deepEqual([report.valid.length, report.invalid.length], [1, 2]);
  for (const raw of [
    'pas du json',
    '{}',
    JSON.stringify({ format: 'autre', version: 1, cards: [] }),
    JSON.stringify({ format: 'projetflow-methodology', version: 2, cards: [] }),
    'x'.repeat(5 * 1024 * 1024 + 1),
  ])
    await assert.rejects(other.madm.cards.importLibrary(raw), env.rejects('E_VALIDATION'), raw.slice(0, 20));
  assert.ok(other.sharedAudit().some((e) => e.action === 'methodology.import'));
  const hostile =
    '{"format":"projetflow-methodology","version":1,"cards":[{"title":"Piégé","phase":"planning","category":"risks","type":"method","__proto__":{"admin":true}}]}';
  await assert.rejects(
    other.madm.cards.importLibrary(hostile, { dryRun: true }),
    (e) => e.code === 'E_VALIDATION' && /illisible/.test(e.message),
    'clé __proto__ refusée par l’analyse',
  );
  assert.equal({}.admin, undefined, 'aucune pollution de prototype');
});

test('usage : compteurs partagés par action, liens vers les objets créés, tableau de bord ; consultations jamais écrites', async () => {
  const env = await methodologyEnv();
  const card = await publishedCard(env);
  await assert.rejects(env.musr.usage.record(card.id, 'task'), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.mmgr.usage.record(card.id, 'inconnu'), env.rejects('E_VALIDATION'));
  await env.mmgr.usage.record(card.id, 'task', { objectId: 'tsk_1', projectId: env.project.id, label: 'Appliquer' });
  await env.mmgr.usage.record(card.id, 'risk', { objectId: 'rsk_1', projectId: env.project.id });
  const stats = await env.mmgr.usage.record(card.id, 'document', { objectId: 'doc_1', projectId: env.project.id });
  assert.deepEqual([stats.tasks, stats.risks, stats.documents, stats.decisions], [1, 1, 1, 0]);
  const stored = (await env.mmgr.cards.get(card.id)).linkedObjects;
  assert.deepEqual(
    stored.map((l) => l.kind),
    ['task', 'risk', 'document'],
  );
  const before = env.mockFs.getFileText(env.root, 'methodology.json');
  const dash = await env.musr.usage.dashboard({ localViews: { [card.id]: 7 } });
  assert.equal(env.mockFs.getFileText(env.root, 'methodology.json'), before, 'le tableau de bord n’écrit rien');
  assert.deepEqual([dash.totals.cards, dash.totals.published, dash.usage.tasks, dash.usage.documents], [1, 1, 1, 1]);
  assert.deepEqual(dash.mostUsed[0], { id: card.id, code: card.code, title: card.title, uses: 3, views: 7 });
  assert.equal(dash.neverUsed.length, 0);
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.use'));
});
