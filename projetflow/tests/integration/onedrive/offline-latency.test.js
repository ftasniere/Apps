/**
 * R5 — Une action de l'interface ne doit pas attendre les retries (200/400/800/1600 ms…) d'un dossier verrouillé ou hors ligne :
 * l'écriture est mise en file tout de suite, puis rejouée en arrière-plan avec attente progressive.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readyEnv } from '../../helpers/onedrive.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const addTask = (id) => (draft) => draft.tasks.push({ id, name: `Tâche ${id}`, progress: 0 });
const disk = (env) => parseEnvelope(env.mockFs.getFileText(env.root, 'tasks.json'));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check, label) => {
  for (let i = 0; i < 300 && !(await check()); i += 1) await wait(10);
  assert.ok(await check(), label);
};

test('R5 : écriture sur fichier verrouillé ⇒ « en attente » immédiat, sans aucune attente de retry', async () => {
  const env = await readyEnv({ retryDelaysMs: [] });
  env.mockFs.fail({ op: 'any', name: 'tasks.json', error: 'InvalidStateError', times: 1000 });
  env.sleeps.length = 0;
  const outcome = await env.onedrive.engine.update('tasks', addTask('t1'));
  assert.equal(outcome.status, 'queued');
  assert.deepEqual(env.sleeps, [], 'aucune attente (sleep) pendant l’action de l’utilisateur');
  assert.equal(env.onedrive.engine.state().status, 'offline');
  assert.equal(env.onedrive.engine.state().pending, 1);
});

test('R5 : la reprise automatique en arrière-plan réécrit le fichier dès que le verrou disparaît', async () => {
  const env = await readyEnv({ retryDelaysMs: [15, 30, 60] });
  env.mockFs.fail({ op: 'any', name: 'tasks.json', error: 'InvalidStateError', times: 3 });
  const outcome = await env.onedrive.engine.update('tasks', addTask('t1'));
  assert.equal(outcome.status, 'queued');
  await until(() => env.onedrive.engine.state().status === 'synced', 'retour à « À jour » sans intervention');
  assert.deepEqual(
    disk(env).tasks.map((t) => t.id),
    ['t1'],
  );
  env.onedrive.engine.stop();
});

test('R5 : après épuisement des reprises, l’écriture reste en file et le rejeu manuel l’écrit', async () => {
  const env = await readyEnv({ retryDelaysMs: [10, 10] });
  env.mockFs.fail({ op: 'any', name: 'tasks.json', error: 'InvalidStateError', times: 100000 });
  await env.onedrive.engine.update('tasks', addTask('t1'));
  await wait(120);
  assert.equal(env.onedrive.engine.state().pending, 1, 'toujours en attente');
  assert.equal(env.onedrive.engine.state().status, 'offline');
  env.mockFs.clearFailures();
  await env.onedrive.engine.flush();
  assert.equal(env.onedrive.engine.state().status, 'synced');
  assert.equal(disk(env).tasks.length, 1);
  env.onedrive.engine.stop();
});

test('R5 : une erreur non retentable (autorisation) n’est pas rejouée en boucle par la reprise', async () => {
  const env = await readyEnv({ retryDelaysMs: [10, 10] });
  env.mockFs.setPermission(env.root, 'prompt');
  const outcome = await env.onedrive.engine.update('tasks', addTask('t1'));
  assert.equal(outcome.status, 'queued');
  await wait(60);
  assert.equal(env.onedrive.engine.state().status, 'permission');
  env.onedrive.engine.stop();
});
