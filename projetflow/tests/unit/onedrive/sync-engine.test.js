import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readyEnv, makeOneDriveEnv } from '../../helpers/onedrive.js';
import { parseEnvelope, sealEnvelope } from '../../../src/data/envelope.js';

const code = (c) => (e) => e.code === c;
const addTask =
  (id, extra = {}) =>
  (draft) => {
    draft.tasks.push({ id, name: `Tâche ${id}`, progress: 0, ...extra });
  };
const disk = (env, name = 'tasks.json') => parseEnvelope(env.mockFs.getFileText(env.root, name));

test('état initial : synchronisé, rien en attente ; déconnecté sans dossier', async () => {
  const env = await readyEnv();
  assert.deepEqual(
    { status: env.onedrive.engine.state().status, pending: env.onedrive.engine.state().pending },
    { status: 'synced', pending: 0 },
  );
  const bare = await makeOneDriveEnv();
  assert.equal(bare.onedrive.engine.state().status, 'disconnected');
});

test('mise à jour réussie : écrite sur disque, statut synchronisé, dernier succès mémorisé', async () => {
  const env = await readyEnv();
  const res = await env.onedrive.engine.update('tasks', addTask('t1'));
  assert.equal(res.status, 'written');
  assert.equal(disk(env).tasks.length, 1);
  assert.equal(env.onedrive.engine.state().lastSyncAt, new Date(env.now()).toISOString());
  assert.equal((await env.onedrive.location.load()).lastSync.status, 'ok');
  assert.equal(await env.onedrive.queue.count(), 0);
});

test('permission perdue (401) : écriture mise en file, aucune perte, statut « permission »', async () => {
  const env = await readyEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  const res = await env.onedrive.engine.update('tasks', addTask('t1'));
  assert.equal(res.status, 'queued');
  assert.equal(env.onedrive.engine.state().status, 'permission');
  assert.equal(env.onedrive.engine.state().pending, 1);
  assert.ok(env.actions().includes('onedrive.error'));
});

test('reprise : permission rendue puis flush → file vidée, données écrites, audit', async () => {
  const env = await readyEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  await env.onedrive.engine.update('tasks', addTask('t1'));
  env.mockFs.setPermission(env.root, 'granted');
  const summary = await env.onedrive.engine.flush();
  assert.deepEqual(summary, { written: 1, remaining: 0, conflicts: 0 });
  assert.deepEqual(
    disk(env).tasks.map((t) => t.id),
    ['t1'],
  );
  assert.equal(env.onedrive.engine.state().status, 'synced');
  assert.ok(env.actions().includes('onedrive.queue.replay'));
});

test('plusieurs modifications hors ligne : fusionnées en une entrée, toutes conservées', async () => {
  const env = await readyEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  await env.onedrive.engine.update('tasks', addTask('t1'));
  await env.onedrive.engine.update('tasks', addTask('t2'));
  assert.equal(await env.onedrive.queue.count(), 1);
  const local = await env.onedrive.engine.read('tasks');
  assert.deepEqual(
    local.envelope.tasks.map((t) => t.id),
    ['t1', 't2'],
    'la lecture reflète les modifications en attente',
  );
  assert.equal(local.local, true);
  env.mockFs.setPermission(env.root, 'granted');
  await env.onedrive.engine.flush();
  assert.deepEqual(
    disk(env).tasks.map((t) => t.id),
    ['t1', 't2'],
  );
});

test('fichier verrouillé durablement ou illisible : file d’attente, statut « hors ligne », reprise ultérieure', async () => {
  const env = await readyEnv();
  env.mockFs.fail({ op: 'close', error: 'InvalidStateError', times: 99 });
  const res = await env.onedrive.engine.update('tasks', addTask('t1'));
  assert.equal(res.status, 'queued');
  assert.equal(env.onedrive.engine.state().status, 'offline');
  assert.equal(env.mockFs.getFileText(env.root, 'tasks.json').includes('t1'), false);
  assert.equal(env.sleeps.length, 0, 'R5 : l’action de l’utilisateur n’attend aucun retry (mise en file immédiate)');
  await env.onedrive.engine.flush(); // rejeu en arrière-plan alors que le fichier reste verrouillé
  assert.ok(env.sleeps.length > 0, 'des retries avec backoff ont eu lieu pendant le rejeu');
  assert.equal(env.onedrive.engine.state().status, 'offline');
  env.mockFs.clearFailures();
  await env.onedrive.engine.flush();
  assert.equal(disk(env).tasks.length, 1);
});

test('dossier en lecture seule (403) : écriture refusée, statut « readonly », rien en file', async () => {
  const env = await readyEnv();
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(() => env.onedrive.engine.update('tasks', addTask('t1')), code('E_FS_READONLY'));
  assert.equal(env.onedrive.engine.state().status, 'readonly');
  assert.equal(await env.onedrive.queue.count(), 0);
});

test('conflit au rejeu : entrée marquée en conflit, version distante intacte, statut « conflict »', async () => {
  const env = await readyEnv();
  await env.onedrive.engine.update('tasks', addTask('t1'));
  env.mockFs.setPermission(env.root, 'prompt');
  await env.onedrive.engine.update('tasks', (d) => (d.tasks[0].progress = 30));
  env.mockFs.setPermission(env.root, 'granted');
  const theirs = await sealEnvelope(
    { ...disk(env), tasks: [{ id: 't1', name: 'Tâche t1', progress: 70 }] },
    { now: env.now(), updatedBy: 'usr_AUTRE' },
  );
  env.mockFs.setFile(env.root, 'tasks.json', JSON.stringify(theirs));
  const summary = await env.onedrive.engine.flush();
  assert.equal(summary.conflicts, 1);
  assert.equal(env.onedrive.engine.state().status, 'conflict');
  assert.equal(disk(env).tasks[0].progress, 70);
  const [conflict] = env.onedrive.engine.conflicts();
  assert.equal(conflict.type, 'queue');
  assert.equal(conflict.conflicts[0].path, 'tasks/t1/progress');
});

test('résolution « ma version » : écrite, version distante archivée localement avant tout écrasement', async () => {
  const env = await readyEnv();
  await env.onedrive.engine.update('tasks', addTask('t1'));
  env.mockFs.setPermission(env.root, 'prompt');
  await env.onedrive.engine.update('tasks', (d) => (d.tasks[0].progress = 30));
  env.mockFs.setPermission(env.root, 'granted');
  env.mockFs.setFile(
    env.root,
    'tasks.json',
    JSON.stringify(
      await sealEnvelope(
        { ...disk(env), tasks: [{ id: 't1', name: 'Tâche t1', progress: 70 }] },
        { now: env.now(), updatedBy: 'usr_AUTRE' },
      ),
    ),
  );
  await env.onedrive.engine.flush();
  const [conflict] = env.onedrive.engine.conflicts();
  await env.onedrive.engine.resolveConflict(conflict.id, { '*': 'mine' });
  assert.equal(disk(env).tasks[0].progress, 30);
  assert.equal(env.onedrive.engine.conflicts().length, 0);
  assert.equal(env.onedrive.engine.state().status, 'synced');
  const archived = await env.kvs.conflictArchive.values();
  assert.equal(archived.length, 1);
  assert.equal(archived[0].theirs.tasks[0].progress, 70, 'la version écartée est conservée');
  assert.ok(env.actions().includes('onedrive.conflict.resolved'));
});

test('résolution « version distante » : la mienne est archivée, rien n’est perdu', async () => {
  const env = await readyEnv();
  await env.onedrive.engine.update('tasks', addTask('t1'));
  env.mockFs.setPermission(env.root, 'prompt');
  await env.onedrive.engine.update('tasks', (d) => (d.tasks[0].progress = 30));
  env.mockFs.setPermission(env.root, 'granted');
  env.mockFs.setFile(
    env.root,
    'tasks.json',
    JSON.stringify(
      await sealEnvelope(
        { ...disk(env), tasks: [{ id: 't1', name: 'Tâche t1', progress: 70 }] },
        { now: env.now(), updatedBy: 'usr_AUTRE' },
      ),
    ),
  );
  await env.onedrive.engine.flush();
  await env.onedrive.engine.resolveConflict(env.onedrive.engine.conflicts()[0].id, { '*': 'theirs' });
  assert.equal(disk(env).tasks[0].progress, 70);
  assert.equal((await env.kvs.conflictArchive.values())[0].mine.tasks[0].progress, 30);
});

test('résolution incomplète : refusée', async () => {
  const env = await readyEnv();
  await env.onedrive.engine.update('tasks', addTask('t1'));
  env.mockFs.setPermission(env.root, 'prompt');
  await env.onedrive.engine.update('tasks', (d) => (d.tasks[0].progress = 30));
  env.mockFs.setPermission(env.root, 'granted');
  env.mockFs.setFile(
    env.root,
    'tasks.json',
    JSON.stringify(
      await sealEnvelope(
        { ...disk(env), tasks: [{ id: 't1', name: 'Tâche t1', progress: 70 }] },
        { now: env.now(), updatedBy: 'usr_AUTRE' },
      ),
    ),
  );
  await env.onedrive.engine.flush();
  await assert.rejects(() => env.onedrive.engine.resolveConflict(env.onedrive.engine.conflicts()[0].id, {}), code('E_CONFLICT_UNRESOLVED'));
});

test('refresh : un changement externe est détecté et notifié', async () => {
  const env = await readyEnv();
  const seen = [];
  env.onedrive.engine.onRemoteChange((domain) => seen.push(domain));
  await env.onedrive.engine.read('tasks');
  env.mockFs.setFile(
    env.root,
    'tasks.json',
    JSON.stringify(await sealEnvelope({ ...disk(env), tasks: [{ id: 'ext' }] }, { now: env.now(), updatedBy: 'usr_AUTRE' })),
  );
  await env.onedrive.engine.refresh();
  assert.deepEqual(seen, ['tasks']);
  await env.onedrive.engine.refresh();
  assert.deepEqual(seen, ['tasks'], 'pas de notification répétée');
});

test('copie de conflit OneDrive : détectée, résolue par fusion, archivée', async () => {
  const env = await readyEnv();
  await env.onedrive.engine.update('tasks', addTask('t1'));
  const copy = await sealEnvelope(
    { ...disk(env), tasks: [...disk(env).tasks, { id: 't2', name: 'Venue de l’autre poste', progress: 0 }] },
    { now: env.now(), updatedBy: 'usr_AUTRE' },
  );
  env.mockFs.setFile(env.root, 'tasks-DESKTOP-XYZ.json', JSON.stringify(copy));
  await env.onedrive.engine.refresh();
  const [c] = env.onedrive.engine.conflicts();
  assert.equal(c.type, 'copy');
  assert.equal(env.onedrive.engine.state().status, 'conflict');
  await env.onedrive.engine.resolveCopy('tasks', c.name, {});
  assert.deepEqual(
    disk(env)
      .tasks.map((t) => t.id)
      .sort(),
    ['t1', 't2'],
  );
  assert.equal(env.mockFs.has(env.root, 'tasks-DESKTOP-XYZ.json'), false);
  assert.equal(env.onedrive.engine.conflicts().length, 0);
});

test('abonnés notifiés des changements d’état', async () => {
  const env = await readyEnv();
  const seen = [];
  env.onedrive.engine.onChange((s) => seen.push(s.status));
  env.mockFs.setPermission(env.root, 'prompt');
  await env.onedrive.engine.update('tasks', addTask('t1'));
  assert.ok(seen.includes('permission'));
});
