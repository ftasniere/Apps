import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createAuditLog, createMemoryAuditSink, createOutboxAuditSink } from '../../../src/security/audit.js';
import { openLocalDb, kv, STORE } from '../../../src/core/idb.js';

const now = () => Date.parse('2026-03-02T09:00:00Z');

test('une entrée d’audit contient auteur, date ISO, action, objet et motif', async () => {
  const sink = createMemoryAuditSink();
  const audit = createAuditLog({ sink, now });
  const entry = await audit.record({
    action: 'role.change',
    actorId: 'usr_A',
    objectType: 'user',
    objectId: 'usr_B',
    oldValue: { roleId: 'manager' },
    newValue: { roleId: 'admin' },
    reason: 'test',
  });
  assert.match(entry.id, /^aud_[0-9A-Z]{26}$/);
  assert.equal(entry.at, '2026-03-02T09:00:00.000Z');
  assert.equal(entry.actorId, 'usr_A');
  assert.deepEqual(entry.oldValue, { roleId: 'manager' });
  assert.deepEqual(sink.list(), [entry]);
});

test('les données sensibles ne sont jamais journalisées', async () => {
  const sink = createMemoryAuditSink();
  const audit = createAuditLog({ sink, now });
  await audit.record({
    action: 'password.reset',
    objectType: 'user',
    objectId: 'usr_B',
    newValue: {
      passwordHash: { hash: 'x', salt: 'y' },
      password: 'z',
      accessToken: 't',
      nested: { secret: 's', keep: 1 },
      roleId: 'manager',
    },
  });
  const text = JSON.stringify(sink.list());
  for (const forbidden of ['passwordHash', '"password"', 'accessToken', 'secret', '"salt"'])
    assert.ok(!text.includes(forbidden), forbidden);
  assert.equal(sink.list()[0].newValue.nested.keep, 1);
  assert.equal(sink.list()[0].newValue.roleId, 'manager');
});

test('une action inconnue est refusée', async () => {
  const audit = createAuditLog({ sink: createMemoryAuditSink(), now });
  await assert.rejects(() => audit.record({ action: 'inconnue', objectType: 'x', objectId: 'y' }), /Action d’audit inconnue/);
});

test('la file d’audit IndexedDB persiste, reste triée et bornée', async () => {
  const factory = new IDBFactory();
  const db = await openLocalDb(factory);
  const sink = createOutboxAuditSink(kv(db, STORE.auditOutbox), { max: 3 });
  const audit = createAuditLog({ sink, now });
  for (let i = 0; i < 5; i += 1) await audit.record({ action: 'login.failure', objectType: 'login-attempt', objectId: `essai-${i}` });
  const reopened = createOutboxAuditSink(kv(await openLocalDb(factory), STORE.auditOutbox), { max: 3 });
  const entries = await reopened.listAsync();
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map((e) => e.objectId),
    ['essai-2', 'essai-3', 'essai-4'],
  );
});
