import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readyEnv, makeOneDriveEnv } from '../../helpers/onedrive.js';
import { sealEnvelope, parseEnvelope } from '../../../src/data/envelope.js';

const code = (c) => (e) => e.code === c;
const task = (id, extra = {}) => ({ id, name: `Tâche ${id}`, progress: 0, ...extra });
const mutate = async (env, base, fn) => sealEnvelope(fn(structuredClone(base)), { now: env.now(), updatedBy: 'usr_TEST' });

test('initialisation : fichiers manquants créés, valides, avec marqueur de jeu de données', async () => {
  const { onedrive, root, mockFs, actions } = await readyEnv();
  for (const f of [
    'users',
    'projects',
    'tasks',
    'risks',
    'resources',
    'documents',
    'decisions',
    'portfolio',
    'settings',
    'audit',
    'roles',
    'app-settings',
  ]) {
    const env = parseEnvelope(mockFs.getFileText(root, `${f}.json`));
    assert.equal(env.schemaVersion, ['settings', 'portfolio', 'decisions', 'documents', 'resources'].includes(f) ? 2 : 1);
    assert.equal(env.revision, 1);
    assert.match(env.contentHash, /^sha256:/);
  }
  assert.ok(JSON.parse(mockFs.getFileText(root, '.projetflow-dataset')).datasetId.startsWith('dst_'));
  assert.deepEqual(await onedrive.fileStore.ensureFiles(), { created: [], existing: 17, corrupt: [] });
  assert.ok(actions().includes('onedrive.init'));
});

test('initialisation partielle : seuls les fichiers manquants sont créés, les existants intacts', async () => {
  const env = await makeOneDriveEnv();
  const root = env.mockFs.createRoot('P');
  env.mockFs.setFile(
    root,
    'tasks.json',
    JSON.stringify({ schemaVersion: 1, revision: 7, tasks: [{ id: 'x' }], milestones: [], baselines: [] }),
  );
  env.onedrive.setPicker(env.mockFs.pickerReturning(root));
  await env.onedrive.access.selectFolder();
  assert.equal(parseEnvelope(env.mockFs.getFileText(root, 'tasks.json')).revision, 7);
  assert.equal(env.mockFs.names(root).filter((n) => n.endsWith('.json')).length, 17);
});

test('un fichier corrompu n’est jamais écrasé par l’initialisation', async () => {
  const env = await makeOneDriveEnv();
  const root = env.mockFs.createRoot('P');
  env.mockFs.setFile(root, 'risks.json', '{ pas du json');
  env.onedrive.setPicker(env.mockFs.pickerReturning(root));
  await env.onedrive.access.selectFolder();
  assert.equal(env.mockFs.getFileText(root, 'risks.json'), '{ pas du json');
  assert.ok(env.actions().includes('onedrive.error'));
});

test('lecture d’un fichier JSON : enveloppe, empreinte, copie locale', async () => {
  const env = await readyEnv();
  const res = await env.onedrive.fileStore.read('tasks');
  assert.equal(res.fromCache, false);
  assert.deepEqual(res.envelope.tasks, []);
  assert.equal(res.integrity, true);
  assert.equal((await env.kvs.fileCache.get('tasks')).hash, res.hash);
});

test('écriture : contenu complet, révision incrémentée, audit sans contenu', async () => {
  const env = await readyEnv();
  const { envelope: base } = await env.onedrive.fileStore.read('tasks');
  const proposed = await mutate(env, base, (d) => ({ ...d, tasks: [task('t1')] }));
  const res = await env.onedrive.fileStore.write('tasks', { base, proposed });
  assert.equal(res.status, 'written');
  const onDisk = parseEnvelope(env.mockFs.getFileText(env.root, 'tasks.json'));
  assert.deepEqual(onDisk.tasks, [task('t1')]);
  assert.equal(onDisk.revision, base.revision + 1);
  const entry = env.sink.list().find((e) => e.action === 'onedrive.write');
  assert.equal(entry.objectId, 'tasks.json');
  assert.ok(!JSON.stringify(entry).includes('Tâche'));
});

test('écriture identique : « unchanged », aucune écriture disque', async () => {
  const env = await readyEnv();
  const { envelope: base } = await env.onedrive.fileStore.read('tasks');
  const before = env.mockFs.state.commits;
  const res = await env.onedrive.fileStore.write('tasks', { base, proposed: base });
  assert.equal(res.status, 'unchanged');
  assert.equal(env.mockFs.state.commits, before);
});

test('modification externe sur d’autres entités : fusion automatique, aucune perte', async () => {
  const env = await readyEnv();
  const { envelope: seed } = await env.onedrive.fileStore.read('tasks');
  const base = await mutate(env, seed, (d) => ({ ...d, tasks: [task('a'), task('b')] }));
  await env.onedrive.fileStore.write('tasks', { base: seed, proposed: base });
  // un autre poste modifie b pendant que nous modifions a
  const theirs = await mutate(env, base, (d) => ({ ...d, tasks: [task('a'), task('b', { name: 'Distante' })] }));
  env.mockFs.setFile(env.root, 'tasks.json', JSON.stringify(theirs));
  const mine = await mutate(env, base, (d) => ({ ...d, tasks: [task('a', { progress: 40 }), task('b')] }));
  const res = await env.onedrive.fileStore.write('tasks', { base, proposed: mine });
  assert.equal(res.status, 'merged');
  const disk = parseEnvelope(env.mockFs.getFileText(env.root, 'tasks.json'));
  assert.equal(disk.tasks.find((t) => t.id === 'a').progress, 40);
  assert.equal(disk.tasks.find((t) => t.id === 'b').name, 'Distante');
  assert.ok(env.actions().includes('onedrive.conflict.detected') && env.actions().includes('onedrive.conflict.resolved'));
});

test('conflit réel : rien n’est écrit, détail fourni', async () => {
  const env = await readyEnv();
  const { envelope: seed } = await env.onedrive.fileStore.read('tasks');
  const base = await mutate(env, seed, (d) => ({ ...d, tasks: [task('a')] }));
  await env.onedrive.fileStore.write('tasks', { base: seed, proposed: base });
  const theirs = await mutate(env, base, (d) => ({ ...d, tasks: [task('a', { progress: 70 })] }));
  env.mockFs.setFile(env.root, 'tasks.json', JSON.stringify(theirs));
  const mine = await mutate(env, base, (d) => ({ ...d, tasks: [task('a', { progress: 30 })] }));
  const res = await env.onedrive.fileStore.write('tasks', { base, proposed: mine });
  assert.equal(res.status, 'conflict');
  assert.equal(res.conflict.conflicts[0].path, 'tasks/a/progress');
  assert.equal(parseEnvelope(env.mockFs.getFileText(env.root, 'tasks.json')).tasks[0].progress, 70, 'la version distante est intacte');
});

test('écriture concurrente pendant l’enregistrement : détectée par la relecture de contrôle', async () => {
  const env = await readyEnv();
  const { envelope: base } = await env.onedrive.fileStore.read('tasks');
  const proposed = await mutate(env, base, (d) => ({ ...d, tasks: [task('mine')] }));
  const other = await mutate(env, base, (d) => ({ ...d, tasks: [task('theirs')] }));
  env.mockFs.afterNextCommit(() => env.mockFs.setFile(env.root, 'tasks.json', JSON.stringify(other)));
  const res = await env.onedrive.fileStore.write('tasks', { base, proposed });
  assert.equal(res.status, 'conflict');
  assert.equal(res.reason, 'verify');
  assert.ok(env.actions().includes('onedrive.conflict.detected'));
});

test('fichier distant supprimé : conflit explicite, pas de recréation silencieuse', async () => {
  const env = await readyEnv();
  const { envelope: base } = await env.onedrive.fileStore.read('tasks');
  await env.root.removeEntry('tasks.json');
  const proposed = await mutate(env, base, (d) => ({ ...d, tasks: [task('x')] }));
  const res = await env.onedrive.fileStore.write('tasks', { base, proposed });
  assert.equal(res.status, 'conflict');
  assert.equal(res.reason, 'missing');
});

test('hors ligne (fichier illisible) : lecture depuis la copie locale', async () => {
  const env = await readyEnv();
  const online = await env.onedrive.fileStore.read('tasks');
  await env.kvs.fileCache.delete('risks'); // aucune copie locale pour ce fichier
  env.mockFs.fail({ op: 'read', error: 'NotReadableError', times: 99 });
  const res = await env.onedrive.fileStore.read('tasks');
  assert.equal(res.fromCache, true);
  assert.deepEqual(res.envelope, online.envelope);
  await assert.rejects(() => env.onedrive.fileStore.read('risks'), code('E_FS_UNREADABLE'));
});

test('empreinte déclarée incohérente : lecture signalée, jamais bloquée', async () => {
  const env = await readyEnv();
  const { envelope } = await env.onedrive.fileStore.read('risks');
  env.mockFs.setFile(env.root, 'risks.json', JSON.stringify({ ...envelope, risks: [{ id: 'r' }] }));
  const res = await env.onedrive.fileStore.read('risks');
  assert.equal(res.integrity, false);
  assert.equal(res.envelope.risks.length, 1);
});

test('copies de conflit OneDrive : détectées, jamais confondues avec les vrais fichiers', async () => {
  const env = await readyEnv();
  for (const n of ['tasks-DESKTOP-ABC123.json', 'tasks (1).json', 'tasksX.json', 'risks-PC1.json', 'notes.txt'])
    env.mockFs.setFile(env.root, n, '{}');
  const copies = await env.onedrive.fileStore.listConflictCopies('tasks');
  assert.deepEqual(copies.map((c) => c.name).sort(), ['tasks (1).json', 'tasks-DESKTOP-ABC123.json']);
});

test('archivage d’une copie de conflit : déplacée dans conflicts/, jamais supprimée', async () => {
  const env = await readyEnv();
  env.mockFs.setFile(env.root, 'tasks-PC9.json', '{"a":1}');
  await env.onedrive.fileStore.archiveCopy('tasks-PC9.json');
  assert.equal(env.mockFs.has(env.root, 'tasks-PC9.json'), false);
  const sub = await env.root.getDirectoryHandle('conflicts');
  assert.equal(sub.node.children.get('tasks-PC9.json').text, '{"a":1}');
});

test('sans dossier attaché : E_FS_NOT_CONNECTED', async () => {
  const env = await makeOneDriveEnv();
  await assert.rejects(() => env.onedrive.fileStore.read('tasks'), code('E_FS_NOT_CONNECTED'));
});

test('un fichier de données dont le nom ressemble à une copie de conflit n’en est pas une (communication-plan.json)', async () => {
  const env = await readyEnv();
  const names = env.mockFs.names(env.root);
  assert.ok(names.includes('communication.json') && names.includes('communication-plan.json'));
  assert.deepEqual(await env.onedrive.fileStore.scanConflictCopies(), []);
  env.mockFs.setFile(env.root, 'communication-DESKTOP-ABC.json', '{}');
  assert.deepEqual(
    (await env.onedrive.fileStore.scanConflictCopies()).map((c) => [c.domain, c.name]),
    [['communication', 'communication-DESKTOP-ABC.json']],
    'une vraie copie reste détectée',
  );
});
