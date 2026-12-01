import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUnifiedNotificationService } from '../../../src/modules/notifications/unified-notification-service.js';
import { createNotificationPrefs } from '../../../src/modules/notifications/notification-prefs.js';
import { memoryKv } from '../../helpers/integration-env.js';

const make = (collectors, role = 'manager') => {
  const kv = memoryKv();
  const auth = { state: () => ({ user: { id: 'usr_1' }, profile: role }), assertCan: () => {} };
  const logged = [];
  const service = createUnifiedNotificationService({
    auth,
    audit: { record: async (e) => logged.push(e) },
    prefs: createNotificationPrefs({ kv, auth }),
    collectors,
  });
  return { service, logged, kv };
};
const ok = (category, id, severity = 'warning') => ({
  category,
  collect: async () => [{ id, category, severity, title: `T ${id}`, message: 'm' }],
});

test('une source en échec est signalée sans bloquer les autres', async () => {
  const { service } = make([ok('a', '1'), { category: 'b', collect: async () => Promise.reject(new Error('hors ligne')) }, ok('c', '3')]);
  const r = await service.list();
  assert.deepEqual(r.items.map((i) => i.id).sort(), ['1', '3']);
  assert.deepEqual(r.unavailable, ['b']);
});

test('doublons fusionnés ; lu conservé entre deux ouvertures ; identifiant inconnu ignoré sans erreur', async () => {
  const { service } = make([ok('a', 'x'), ok('a', 'x'), ok('a', 'y')]);
  assert.equal((await service.list()).items.length, 2);
  assert.equal(await service.markRead(['x', 'x', 'zzz']), 2);
  const r = await service.list();
  assert.equal(r.items.find((i) => i.id === 'x').read, true);
  assert.equal(r.counts.unread, 1);
});

test('journalisation : critique seulement, une fois ; catégorie masquée jamais journalisée', async () => {
  const { service, logged } = make([
    ok('risk_critical', 'r1', 'critical'),
    ok('decision_pending', 'd1', 'warning'),
    ok('document_validation', 'v1', 'critical'),
  ]);
  await service.setMuted(['document_validation']);
  await service.list();
  await service.list();
  assert.deepEqual(
    logged.map((e) => e.objectId),
    ['r1'],
  );
  assert.equal(logged[0].action, 'notification.important');
});
