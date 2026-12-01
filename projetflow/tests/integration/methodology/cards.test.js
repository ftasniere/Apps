import { test } from 'node:test';
import assert from 'node:assert/strict';
import { methodologyEnv, publishedCard } from '../../helpers/methodology-env.js';

test('création : minimum requis, code automatique, brouillon, auteur par défaut, taxonomie contrôlée, journal', async () => {
  const env = await methodologyEnv();
  for (const [field, value] of [
    ['title', ''],
    ['phase', ''],
    ['category', 'magie'],
    ['type', ''],
    ['phase', 'weekend'],
  ])
    await assert.rejects(env.mmgr.cards.create(env.card({ [field]: value })), env.rejects('E_VALIDATION'), field);
  const created = await env.mmgr.cards.create(env.card());
  assert.deepEqual([created.status, created.version, created.code], ['draft', '1.0', 'FM-001']);
  assert.equal((await env.mmgr.cards.create(env.card({ title: 'Seconde' }))).code, 'FM-002');
  assert.equal(created.usageStats.tasks, 0);
  const stored = env.disk('methodology.json').cards;
  assert.equal(stored.length, 2);
  assert.deepEqual(
    stored[0].audit.map((a) => a.action),
    ['methodology.create'],
  );
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.create'));
  await assert.rejects(
    env.mmgr.cards.create(env.card({ code: 'FM-001' })),
    (e) => e.code === 'E_VALIDATION' && /déjà utilisé/.test(e.message),
  );
});

test('modification d’un brouillon : validée, journalisée ; une fiche publiée n’est pas modifiable directement', async () => {
  const env = await methodologyEnv();
  const card = await env.mmgr.cards.create(env.card());
  const updated = await env.mmgr.cards.update(card.id, { title: 'Registre des risques v2', keywords: ['risque', ' risque ', 'menace'] });
  assert.equal(updated.title, 'Registre des risques v2');
  assert.deepEqual(updated.keywords, ['risque', 'menace'], 'mots-clés nettoyés et dédupliqués');
  await assert.rejects(env.mmgr.cards.update(card.id, { phase: 'weekend' }), env.rejects('E_VALIDATION'));
  await assert.rejects(
    env.mmgr.cards.update(card.id, { longDescription: [{ type: 'html', text: '<b>x</b>' }] }),
    env.rejects('E_VALIDATION'),
  );
  const published = await publishedCard(env, { title: 'Fiche publiée' });
  await assert.rejects(
    env.mmgr.cards.update(published.id, { title: 'Modifiée' }),
    (e) => e.code === 'E_VALIDATION' && /nouvelle version/.test(e.message),
  );
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.update'));
});

test('contenu structuré en blocs : stocké tel quel, jamais interprété ; contenu hostile conservé comme texte', async () => {
  const env = await methodologyEnv();
  const hostile = '<img src=x onerror=alert(1)> <script>window.__x=1</script>';
  const card = await env.mmgr.cards.create(
    env.card({
      title: hostile,
      longDescription: [
        { type: 'paragraph', text: hostile },
        { type: 'list', items: [hostile] },
      ],
      pitfalls: [hostile],
    }),
  );
  const stored = env.disk('methodology.json').cards.find((c) => c.id === card.id);
  assert.equal(stored.title, hostile);
  assert.deepEqual(stored.longDescription, [
    { type: 'paragraph', text: hostile },
    { type: 'list', items: [hostile] },
  ]);
  assert.equal(await env.musr.cards.get(card.id).catch((e) => e.code), 'E_NOT_FOUND', 'brouillon : invisible d’un Utilisateur');
});

test('visibilité : un Utilisateur ne voit que les fiches publiées ou obsolètes ; recherche et consultation comprises', async () => {
  const env = await methodologyEnv();
  const draft = await env.mmgr.cards.create(env.card({ title: 'Brouillon secret' }));
  const published = await publishedCard(env, { title: 'Fiche publique' });
  const titles = async (service) => (await service.cards.list({}, { page: 1, size: 50 })).items.map((c) => c.title).sort();
  assert.deepEqual(await titles(env.musr), ['Fiche publique']);
  assert.deepEqual(await titles(env.mmgr), ['Brouillon secret', 'Fiche publique']);
  await assert.rejects(env.musr.cards.get(draft.id), env.rejects('E_NOT_FOUND'));
  assert.equal((await env.musr.cards.get(published.id)).title, 'Fiche publique');
  assert.equal((await env.musr.cards.list({ text: 'secret' })).total, 0, 'la recherche ne révèle pas un brouillon');
  await env.mmgr.reviews.unpublish(published.id, { reason: 'À revoir' });
  assert.deepEqual(await titles(env.musr), [], 'dépubliée : retirée de la bibliothèque');
});

test('duplication : copie en brouillon sans revues ni liens, compteur de l’original, code neuf', async () => {
  const env = await methodologyEnv();
  const source = await publishedCard(env);
  const copy = await env.mmgr.cards.duplicate(source.id);
  assert.deepEqual([copy.status, copy.version, copy.code, copy.title], ['draft', '1.0', 'FM-002', 'Registre des risques (copie)']);
  assert.deepEqual([copy.reviews.length, copy.versions.length, copy.linkedObjects.length], [0, 0, 0]);
  assert.deepEqual(copy.steps, source.steps);
  assert.equal((await env.mmgr.cards.get(source.id)).usageStats.duplications, 1);
  await assert.rejects(env.musr.cards.duplicate(source.id), env.rejects('E_FORBIDDEN'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.duplicate'));
});

test('archivage, désarchivage, obsolescence et suppression logique (Administrateur, motif) avec historique conservé', async () => {
  const env = await methodologyEnv();
  const published = await publishedCard(env);
  await assert.rejects(env.mmgr.cards.markObsolete(published.id, {}), env.rejects('E_VALIDATION'), 'motif obligatoire');
  assert.equal((await env.mmgr.cards.markObsolete(published.id, { reason: 'Remplacée' })).status, 'obsolete');
  assert.equal((await env.musr.cards.get(published.id)).status, 'obsolete', 'obsolète : consultable, signalée');
  const archived = await env.mmgr.cards.archive(published.id, 'Fin de vie');
  assert.equal(archived.status, 'archived');
  assert.equal((await env.musr.cards.list({}, { page: 1, size: 50 })).total, 0);
  assert.equal((await env.mmgr.cards.list({ filters: { includeArchived: true } })).total, 1);
  assert.equal((await env.mmgr.cards.list({})).total, 0, 'archivée : masquée par défaut');
  assert.equal((await env.mmgr.cards.unarchive(published.id)).status, 'draft');
  await assert.rejects(env.mmgr.cards.remove(published.id, 'x'), env.rejects('E_FORBIDDEN'), 'suppression : Administrateur seulement');
  await assert.rejects(env.madm.cards.remove(published.id, '  '), env.rejects('E_VALIDATION'));
  const removed = await env.madm.cards.remove(published.id, 'Doublon');
  assert.equal(removed.status, 'deleted');
  const kept = env.disk('methodology.json').cards.find((c) => c.id === published.id);
  assert.ok(kept.deletedAt && kept.versions !== undefined && kept.audit.length > 3, 'suppression logique : historique conservé');
  await assert.rejects(env.mmgr.cards.get(published.id), env.rejects('E_NOT_FOUND'));
  assert.equal((await env.madm.cards.get(published.id)).status, 'deleted', 'visible de l’Administrateur');
  assert.equal((await env.madm.cards.restoreDeleted(published.id)).status, 'draft');
  const actions = env.sharedAudit().map((e) => e.action);
  for (const a of ['methodology.obsolete', 'methodology.archive', 'methodology.unarchive', 'methodology.delete', 'methodology.undelete'])
    assert.ok(actions.includes(a), a);
});

test('verrou d’édition : un seul éditeur à la fois, levé à l’enregistrement ou par un Administrateur, bail expirant', async () => {
  const env = await methodologyEnv();
  const card = await env.mmgr.cards.create(env.card());
  const locked = await env.mmgr.cards.lock(card.id);
  assert.equal(locked.lock.byId, 'usr_MANAGER');
  await assert.rejects(env.madm.cards.update(card.id, { title: 'Intrus' }), env.rejects('E_LOCKED'));
  await assert.rejects(env.madm.cards.lock(card.id), env.rejects('E_LOCKED'));
  await env.mmgr.cards.update(card.id, { title: 'Titre du détenteur' });
  assert.equal((await env.mmgr.cards.get(card.id)).lock, null, 'l’enregistrement lève le verrou');
  await env.mmgr.cards.lock(card.id);
  await assert.rejects(env.madm.cards.unlock(card.id), env.rejects('E_FORBIDDEN'));
  assert.equal((await env.madm.cards.unlock(card.id, { force: true })).lock, null);
  await env.mmgr.cards.lock(card.id);
  env.clock.t += 31 * 60_000;
  assert.equal(
    (await env.madm.cards.update(card.id, { title: 'Après expiration' })).title,
    'Après expiration',
    'bail de 30 minutes expiré',
  );
  const ok = await publishedCard(env, { title: 'Publiée' });
  await assert.rejects(env.mmgr.cards.lock(ok.id), env.rejects('E_VALIDATION'), 'seul un brouillon se verrouille');
  const actions = env.sharedAudit().map((e) => e.action);
  assert.ok(actions.includes('methodology.lock') && actions.includes('methodology.unlock'));
});

test('commentaires : réservés à ceux qui peuvent écrire, bornés, répondre à un commentaire existant', async () => {
  const env = await methodologyEnv();
  const card = await publishedCard(env);
  await assert.rejects(env.mmgr.cards.addComment(card.id, { text: ' ' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mmgr.cards.addComment(card.id, { text: 'x'.repeat(4001) }), env.rejects('E_VALIDATION'));
  const first = await env.mmgr.cards.addComment(card.id, { text: 'Utile en phase de cadrage' });
  const parent = first.comments[0].id;
  const reply = await env.madm.cards.addComment(card.id, { text: 'Merci', parentId: parent });
  assert.equal(reply.comments[1].parentId, parent);
  await assert.rejects(env.mmgr.cards.addComment(card.id, { text: 'x', parentId: 'cmt_absent' }), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.musr.cards.addComment(card.id, { text: 'x' }), env.rejects('E_FORBIDDEN'));
});

test('permissions : lecture publique, écriture réservée au Gestionnaire et à l’Administrateur, suppression et taxonomie à l’Administrateur', async () => {
  const env = await methodologyEnv();
  const draft = await env.mmgr.cards.create(env.card());
  for (const attempt of [
    () => env.musr.cards.create(env.card()),
    () => env.musr.cards.update(draft.id, { title: 'x' }),
    () => env.musr.reviews.requestReview(draft.id, { reviewerIds: [env.manager.id] }),
    () => env.musr.reviews.validate(draft.id, { decision: 'approved' }),
    () => env.musr.reviews.publish(draft.id),
    () => env.musr.cards.archive(draft.id),
    () => env.mmgr.cards.remove(draft.id, 'x'),
    () => env.mmgr.taxonomy.saveList('tags', []),
    () => env.mmgr.taxonomy.saveRules([]),
    () => env.mmgr.cards.saveSettings({}),
    () => env.mmgr.cards.importLibrary('{}'),
    () => env.musr.cards.exportLibrary(),
  ])
    await assert.rejects(attempt(), env.rejects('E_FORBIDDEN'));
});

test('restrictions de droits par l’Administrateur : on peut retirer un droit, jamais en ajouter ni retirer l’Administrateur', async () => {
  const env = await methodologyEnv();
  const card = await env.mmgr.cards.create(env.card());
  await assert.rejects(
    env.madm.cards.saveSettings({ allowedRoles: { validate: ['user', 'manager', 'admin'] } }),
    (e) => e.code === 'E_VALIDATION' && /restreints/.test(e.message),
    'élargissement refusé',
  );
  await assert.rejects(
    env.madm.cards.saveSettings({ allowedRoles: { publish: ['manager'] } }),
    (e) => e.code === 'E_VALIDATION' && /conserver ce droit/.test(e.message),
  );
  await assert.rejects(
    env.madm.cards.saveSettings({ allowedRoles: { delete: ['manager', 'admin'] } }),
    env.rejects('E_VALIDATION'),
    'suppression : Administrateur seulement',
  );
  await env.madm.cards.saveSettings({ allowedRoles: { publish: ['admin'], create: ['admin'] } });
  await assert.rejects(
    env.mmgr.cards.create(env.card({ title: 'Autre' })),
    (e) => e.code === 'E_FORBIDDEN' && /restreinte/.test(e.message),
  );
  assert.equal((await env.madm.cards.create(env.card({ title: 'Par l’Administrateur' }))).status, 'draft');
  assert.equal((await env.mmgr.cards.update(card.id, { title: 'Reste permis' })).title, 'Reste permis', 'les autres droits ne bougent pas');
  assert.ok(env.sharedAudit().some((e) => e.action === 'methodology.settings.update'));
  for (const bad of [{ minReviewers: 0 }, { lockMinutes: 1 }, { reviewIntervalMonths: 100 }, { allowPublishWithoutValidation: 'oui' }])
    await assert.rejects(env.madm.cards.saveSettings(bad), env.rejects('E_VALIDATION'), JSON.stringify(bad));
});
