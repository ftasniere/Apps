/**
 * Erreurs OneDrive et mode hors ligne pour la communication projet. Équivalences (pas de HTTP : dossier synchronisé) :
 * 401 → autorisation du navigateur retirée ; 403 → lecture seule ; 404 → fichier absent ; 409 → verrouillé ou modifié ailleurs ;
 * réseau → fichier illisible. 429 : aucun équivalent. Une diffusion n'est jamais enregistrée à moitié.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { communicationEnv, validatedCommunication } from '../../helpers/communication-env.js';
import { toUserMessage } from '../../../src/core/errors.js';
import { sealEnvelope } from '../../../src/data/envelope.js';

const state = (env) => env.engine.state();

test('401 : autorisation retirée ⇒ écriture en file (« autorisation requise »), écrite à la réautorisation', async () => {
  const env = await communicationEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  await env.mgr.communications.create(env.input({ title: 'Hors autorisation' }));
  assert.deepEqual([state(env).status, state(env).pending > 0], ['permission', true]);
  assert.equal(env.disk('communication.json').communications.length, 0);
  assert.equal((await env.mgr.communications.list({})).total, 1, 'consultable depuis la file locale');
  env.mockFs.setPermission(env.root, 'granted');
  await env.engine.flush();
  assert.equal(state(env).status, 'synced');
  assert.equal(env.disk('communication.json').communications[0].title, 'Hors autorisation');
});

test('403 : lecture seule ⇒ erreur explicite, rien en file, la diffusion n’est pas enregistrée', async () => {
  const env = await communicationEnv();
  const ok = await validatedCommunication(env);
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(env.mgr.communications.send(ok.id, { confirm: true }), env.rejects('E_FS_READONLY'));
  assert.equal(state(env).status, 'readonly');
  assert.equal(await env.onedrive.queue.count(), 0);
  assert.equal((await env.usr.communications.get(ok.id)).status, 'validated', 'toujours « validé » : aucune diffusion fantôme');
});

test('404 : fichier absent ⇒ message explicite ; 409 verrouillé ⇒ mise en file immédiate puis reprise', async () => {
  const env = await communicationEnv();
  env.mockFs.fail({ op: 'read', name: 'communication.json', error: 'NotFoundError', times: 1 });
  await env.engine.read('communication').then(
    () => assert.fail('erreur attendue'),
    (error) => assert.equal(toUserMessage(error), 'Fichier ou dossier introuvable.'),
  );
  env.mockFs.fail({ op: 'any', name: 'communication.json', error: 'InvalidStateError', times: 1000 });
  env.sleeps.length = 0;
  const comm = await env.mgr.communications.create(env.input({ title: 'Verrouillée' }));
  assert.deepEqual(env.sleeps, [], 'aucune attente pendant l’action');
  assert.equal(state(env).status, 'offline');
  env.mockFs.clearFailures();
  await env.engine.flush();
  assert.equal(env.disk('communication.json').communications[0].id, comm.id);
});

test('409 : même communication modifiée par un autre poste ⇒ conflit explicite, jamais d’écrasement silencieux', async () => {
  const env = await communicationEnv();
  const comm = await env.mgr.communications.create(env.input({ title: 'Titre initial' }));
  env.mockFs.fail({ op: 'any', name: 'communication.json', error: 'InvalidStateError', times: 1000 });
  await env.mgr.communications.update(comm.id, { title: 'Titre local' });
  env.mockFs.clearFailures();
  const remote = env.disk('communication.json');
  remote.communications[0].title = 'Titre distant';
  env.mockFs.setFile(
    env.root,
    'communication.json',
    JSON.stringify(await sealEnvelope(remote, { now: env.clock.t, updatedBy: 'usr_AUTRE' })),
  );
  await env.engine.flush();
  assert.deepEqual([state(env).status, state(env).conflicts], ['conflict', 1]);
  assert.equal(env.disk('communication.json').communications[0].title, 'Titre distant');
});

test('fichier tronqué : dernière copie saine affichée, fichier jamais réécrit', async () => {
  const env = await communicationEnv();
  const comm = await env.mgr.communications.create(env.input({ title: 'Saine' }));
  const healthy = env.mockFs.getFileText(env.root, 'communication.json');
  env.mockFs.setFile(env.root, 'communication.json', healthy.slice(0, 40));
  await env.engine.refresh();
  assert.equal((await env.usr.communications.get(comm.id)).title, 'Saine');
  assert.equal(env.mockFs.getFileText(env.root, 'communication.json'), healthy.slice(0, 40), 'jamais réécrit');
});
