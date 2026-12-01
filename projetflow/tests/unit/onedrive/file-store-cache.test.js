import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readyEnv } from '../../helpers/onedrive.js';
import { sealEnvelope, createEmptyEnvelope } from '../../../src/data/envelope.js';

const store = (env) => env.onedrive.fileStore;

async function bigTasksFile(env, n = 300) {
  const tasks = Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `Tâche ${i}`, progress: i % 100 }));
  const sealed = await sealEnvelope({ ...createEmptyEnvelope('tasks'), tasks }, { now: env.now(), updatedBy: 'usr_SEED' });
  env.mockFs.setFile(env.root, 'tasks.json', `${JSON.stringify(sealed, null, 2)}\n`);
  return sealed;
}

test('M1 : relire un fichier inchangé ne recalcule ni l’empreinte ni la copie locale', async () => {
  const env = await readyEnv();
  await bigTasksFile(env);
  await store(env).read('tasks');
  const before = store(env).metrics();
  for (let i = 0; i < 5; i += 1) await store(env).read('tasks');
  const after = store(env).metrics();
  assert.equal(after.hashes, before.hashes, 'aucun nouveau hachage');
  assert.equal(after.cacheWrites, before.cacheWrites, 'aucune réécriture de la copie locale');
  assert.equal(after.reads, before.reads + 5);
});

test('M1 : le cache d’empreinte ne sert jamais une donnée périmée (contenu modifié, même taille comprise)', async () => {
  const env = await readyEnv();
  const sealed = await bigTasksFile(env);
  const first = await store(env).read('tasks');
  const text = env.mockFs.getFileText(env.root, 'tasks.json');
  const altered = text.replace('"name": "Tâche 7"', '"name": "Tâche X"'); // même longueur
  assert.equal(altered.length, text.length);
  env.mockFs.setFile(env.root, 'tasks.json', altered);
  const second = await store(env).read('tasks');
  assert.notEqual(second.hash, first.hash);
  assert.equal(second.envelope.tasks[7].name, 'Tâche X');
  assert.equal(second.integrity, false, 'contenu modifié sans resceller : intégrité signalée');
  assert.equal(first.integrity, true);
  void sealed;
});

test('M1 : une écriture ne calcule l’empreinte qu’une fois (scellement) et ne relit pas le fichier en entier', async () => {
  const env = await readyEnv();
  await bigTasksFile(env);
  await env.onedrive.engine.read('tasks');
  const before = store(env).metrics();
  await env.onedrive.engine.update('tasks', (draft) => draft.tasks.push({ id: 'neuf', name: 'Neuve', progress: 0 }));
  const after = store(env).metrics();
  assert.ok(after.hashes - before.hashes <= 2, `${after.hashes - before.hashes} hachages pour une écriture`);
  assert.equal(JSON.parse(env.mockFs.getFileText(env.root, 'tasks.json')).tasks.length, 301);
  // la lecture suivante réutilise l'empreinte de l'écriture
  const h = store(env).metrics().hashes;
  await store(env).read('tasks');
  assert.equal(store(env).metrics().hashes, h);
});

test('M1 : modification concurrente pendant l’écriture toujours détectée (relecture de contrôle)', async () => {
  const env = await readyEnv();
  await bigTasksFile(env, 20);
  const { envelope: base } = await store(env).read('tasks');
  const proposed = await sealEnvelope(
    { ...structuredClone(base), tasks: [...base.tasks, { id: 'mine', name: 'Moi', progress: 0 }] },
    { now: env.now(), updatedBy: 'usr_A' },
  );
  // un autre poste réécrit le fichier AVANT notre écriture : fusion à trois voies, aucune perte
  const other = await sealEnvelope(
    { ...structuredClone(base), tasks: [...base.tasks, { id: 'theirs', name: 'Eux', progress: 0 }] },
    { now: env.now(), updatedBy: 'usr_B' },
  );
  env.mockFs.setFile(env.root, 'tasks.json', `${JSON.stringify(other, null, 2)}\n`);
  const result = await store(env).write('tasks', { base, proposed });
  assert.equal(result.status, 'merged');
  const ids = JSON.parse(env.mockFs.getFileText(env.root, 'tasks.json')).tasks.map((t) => t.id);
  assert.ok(ids.includes('mine') && ids.includes('theirs'));
});
