import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeOneDriveEnv } from '../../helpers/onedrive.js';

const entry = (domain, n) => ({ domain, base: { revision: 1, rows: [] }, proposed: { revision: 2, rows: [n] } });

test('enqueue persiste en IndexedDB et survit à un rechargement', async () => {
  const env = await makeOneDriveEnv();
  await env.onedrive.queue.enqueue(entry('tasks', 1));
  const again = await makeOneDriveEnv({ factory: env.factory, clock: env.clock });
  const list = await again.onedrive.queue.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].domain, 'tasks');
  assert.equal(list[0].status, 'pending');
  assert.match(list[0].id, /^wq_[0-9A-Z]{26}$/);
});

test('les écritures successives d’un même fichier sont fusionnées en gardant la base d’origine', async () => {
  const { onedrive } = await makeOneDriveEnv();
  const first = await onedrive.queue.enqueue(entry('tasks', 1));
  const second = await onedrive.queue.enqueue(entry('tasks', 2));
  assert.equal(second.id, first.id);
  const [only] = await onedrive.queue.list();
  assert.deepEqual(only.proposed.rows, [2]);
  assert.deepEqual(only.base.rows, []);
  assert.equal(await onedrive.queue.count(), 1);
});

test('fichiers différents : entrées distinctes, ordre d’arrivée conservé', async () => {
  const { onedrive, clock } = await makeOneDriveEnv();
  await onedrive.queue.enqueue(entry('risks', 1));
  clock.advance(1000);
  await onedrive.queue.enqueue(entry('tasks', 1));
  assert.deepEqual(
    (await onedrive.queue.list()).map((e) => e.domain),
    ['risks', 'tasks'],
  );
});

test('update, remove et échecs enregistrés', async () => {
  const { onedrive } = await makeOneDriveEnv();
  const e = await onedrive.queue.enqueue(entry('tasks', 1));
  await onedrive.queue.update(e.id, { attempts: 2, lastError: { code: 'E_FS_LOCKED', message: 'Verrouillé' } });
  const [got] = await onedrive.queue.list();
  assert.equal(got.attempts, 2);
  assert.equal(got.lastError.code, 'E_FS_LOCKED');
  await onedrive.queue.remove(e.id);
  assert.equal(await onedrive.queue.count(), 0);
});

test('une nouvelle écriture sur une entrée en conflit la remet en attente', async () => {
  const { onedrive } = await makeOneDriveEnv();
  const e = await onedrive.queue.enqueue(entry('tasks', 1));
  await onedrive.queue.update(e.id, { status: 'conflict', conflict: { conflicts: [{ path: 'x' }] } });
  await onedrive.queue.enqueue(entry('tasks', 3));
  const [got] = await onedrive.queue.list();
  assert.equal(got.status, 'pending');
  assert.equal(got.conflict, undefined);
});
