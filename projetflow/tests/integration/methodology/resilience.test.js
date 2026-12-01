/** Erreurs OneDrive et mode hors ligne pour la boîte à outils méthodologique (401 → permission, 403 → lecture seule, 409 → verrou ou conflit). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { methodologyEnv, validatedCard } from '../../helpers/methodology-env.js';
import { sealEnvelope } from '../../../src/data/envelope.js';

const state = (env) => env.engine.state();

test('401 : autorisation retirée ⇒ écriture en file, écrite à la réautorisation', async () => {
  const env = await methodologyEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  await env.mmgr.cards.create(env.card({ title: 'Hors autorisation' }));
  assert.equal(state(env).status, 'permission');
  assert.equal(env.disk('methodology.json').cards.length, 0);
  assert.equal((await env.mmgr.cards.list({})).total, 1, 'la fiche reste consultable depuis la file locale');
  env.mockFs.setPermission(env.root, 'granted');
  await env.engine.flush();
  assert.equal(state(env).status, 'synced');
  assert.equal(env.disk('methodology.json').cards[0].title, 'Hors autorisation');
});

test('403 : lecture seule ⇒ erreur explicite, rien en file, aucune validation fantôme ; consultation possible', async () => {
  const env = await methodologyEnv();
  const card = await validatedCard(env);
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(env.mmgr.reviews.publish(card.id), env.rejects('E_FS_READONLY'));
  assert.equal(state(env).status, 'readonly');
  assert.equal(await env.onedrive.queue.count(), 0);
  assert.equal((await env.mmgr.cards.get(card.id)).status, 'validated');
});

test('404 : fichier absent ⇒ message explicite ; 409 : verrouillé ⇒ mise en file immédiate puis reprise', async () => {
  const env = await methodologyEnv();
  env.mockFs.fail({ op: 'read', name: 'methodology.json', error: 'NotFoundError', times: 1 });
  await env.engine.read('methodology').then(
    () => assert.fail('erreur attendue'),
    (error) => assert.equal(error.code, 'E_FS_NOT_FOUND'),
  );
  env.mockFs.fail({ op: 'any', name: 'methodology.json', error: 'InvalidStateError', times: 1000 });
  env.sleeps.length = 0;
  const card = await env.mmgr.cards.create(env.card({ title: 'Verrouillée' }));
  assert.deepEqual(env.sleeps, [], 'aucune attente pendant l’action');
  assert.equal(state(env).status, 'offline');
  env.mockFs.clearFailures();
  await env.engine.flush();
  assert.equal(env.disk('methodology.json').cards[0].id, card.id);
});

test('409 : même fiche modifiée par un autre poste ⇒ conflit explicite, jamais d’écrasement silencieux', async () => {
  const env = await methodologyEnv();
  const card = await env.mmgr.cards.create(env.card({ title: 'Titre initial' }));
  env.mockFs.fail({ op: 'any', name: 'methodology.json', error: 'InvalidStateError', times: 1000 });
  await env.mmgr.cards.update(card.id, { title: 'Titre local' });
  env.mockFs.clearFailures();
  const remote = env.disk('methodology.json');
  remote.cards[0].title = 'Titre distant';
  env.mockFs.setFile(
    env.root,
    'methodology.json',
    JSON.stringify(await sealEnvelope(remote, { now: env.clock.t, updatedBy: 'usr_AUTRE' })),
  );
  await env.engine.flush();
  assert.deepEqual([state(env).status, state(env).conflicts], ['conflict', 1]);
  assert.equal(env.disk('methodology.json').cards[0].title, 'Titre distant');
});

test('fichier tronqué : dernière copie saine affichée, fichier jamais réécrit', async () => {
  const env = await methodologyEnv();
  const card = await validatedCard(env);
  const healthy = env.mockFs.getFileText(env.root, 'methodology.json');
  env.mockFs.setFile(env.root, 'methodology.json', healthy.slice(0, 40));
  await env.engine.refresh();
  assert.equal((await env.mmgr.cards.get(card.id)).title, 'Registre des risques');
  assert.equal(env.mockFs.getFileText(env.root, 'methodology.json'), healthy.slice(0, 40));
});
