/** Erreurs OneDrive et mode hors ligne pour la météo projet (401 → permission, 403 → lecture seule, 409 → verrou ou conflit). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherEnv } from '../../helpers/weather-env.js';
import { sealEnvelope } from '../../../src/data/envelope.js';

const dims = async (env) =>
  (await env.wmgr.weather.evaluate(env.project.id)).dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' }));

test('401 : autorisation retirée ⇒ écriture en file, écrite à la réautorisation', async () => {
  const env = await weatherEnv();
  const dimensions = await dims(env);
  env.mockFs.setPermission(env.root, 'prompt');
  await env.wmgr.weather.create(env.winput({ dimensions }));
  assert.equal(env.engine.state().status, 'permission');
  assert.equal(env.disk('project-weather.json').weathers.length, 0);
  env.mockFs.setPermission(env.root, 'granted');
  await env.engine.flush();
  assert.equal(env.engine.state().status, 'synced');
  assert.equal(env.disk('project-weather.json').weathers.length, 1);
});

test('403 : lecture seule ⇒ erreur explicite, rien en file ; la météo existante reste consultable', async () => {
  const env = await weatherEnv();
  const w = await env.wmgr.weather.create(env.winput({ dimensions: await dims(env) }));
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(env.wmgr.weather.validate(w.id), env.rejects('E_FS_READONLY'));
  assert.equal(env.engine.state().status, 'readonly');
  assert.equal(await env.onedrive.queue.count(), 0);
  assert.equal((await env.wusr.weather.get(w.id)).state, 'draft', 'non validée : aucune validation fantôme');
});

test('409 : fichier verrouillé ⇒ mise en file immédiate puis reprise ; conflit d’un autre poste ⇒ jamais d’écrasement silencieux', async () => {
  const env = await weatherEnv();
  const dimensions = await dims(env);
  const w = await env.wmgr.weather.create(env.winput({ dimensions }));
  env.mockFs.fail({ op: 'any', name: 'project-weather.json', error: 'InvalidStateError', times: 1000 });
  env.sleeps.length = 0;
  await env.wmgr.weather.update(w.id, { summary: 'Texte local' });
  assert.deepEqual(env.sleeps, [], 'aucune attente de retry pendant l’action');
  assert.equal(env.engine.state().status, 'offline');
  env.mockFs.clearFailures();
  const remote = env.disk('project-weather.json');
  remote.weathers[0].summary = 'Texte distant';
  env.mockFs.setFile(
    env.root,
    'project-weather.json',
    JSON.stringify(await sealEnvelope(remote, { now: env.clock.t, updatedBy: 'usr_AUTRE' })),
  );
  await env.engine.flush();
  assert.deepEqual([env.engine.state().status, env.engine.state().conflicts], ['conflict', 1]);
  assert.equal(env.disk('project-weather.json').weathers[0].summary, 'Texte distant');
});

test('fichier tronqué : dernière copie saine affichée, fichier jamais réécrit', async () => {
  const env = await weatherEnv();
  const w = await env.wmgr.weather.create(env.winput({ dimensions: await dims(env), summary: 'Saine' }));
  const healthy = env.mockFs.getFileText(env.root, 'project-weather.json');
  env.mockFs.setFile(env.root, 'project-weather.json', healthy.slice(0, 40));
  await env.engine.refresh();
  assert.equal((await env.wusr.weather.get(w.id)).summary, 'Saine');
  assert.equal(env.mockFs.getFileText(env.root, 'project-weather.json'), healthy.slice(0, 40));
});
