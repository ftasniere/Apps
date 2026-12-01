import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSettings } from '../../../src/security/session-settings.js';
import { DEFAULT_IDLE_MS, DEFAULT_MAX_MS } from '../../../src/security/session.js';
import { fakeAuth } from '../../helpers/projects.js';

function setup(role) {
  let config = { idleTimeoutMs: DEFAULT_IDLE_MS, maxLifetimeMs: DEFAULT_MAX_MS };
  const records = [];
  const session = {
    getConfig: () => ({ ...config }),
    async setConfig(next) {
      if (next.idleTimeoutMs > next.maxLifetimeMs || next.idleTimeoutMs < 60_000)
        throw Object.assign(new Error('durée invalide'), { code: 'E_VALIDATION' });
      config = { ...next };
    },
  };
  const audit = { record: async (entry) => records.push(entry) };
  return { service: createSessionSettings({ session, auth: fakeAuth(role), audit }), records, read: () => config };
}

test('R3 : seul l’Administrateur change les durées de session ; Utilisateur et Gestionnaire sont refusés, rien n’est écrit ni journalisé', async () => {
  for (const role of ['user', 'manager']) {
    const env = setup(role);
    await assert.rejects(
      env.service.setConfig({ idleTimeoutMs: 600_000, maxLifetimeMs: 3_600_000 }),
      (error) => error.code === 'E_FORBIDDEN',
      role,
    );
    assert.equal(env.read().idleTimeoutMs, DEFAULT_IDLE_MS, `${role} : réglage inchangé`);
    assert.deepEqual(env.records, [], `${role} : aucune entrée de journal`);
  }
});

test('R3 : l’Administrateur enregistre les durées ; l’action est journalisée avec les valeurs avant et après', async () => {
  const env = setup('admin');
  const saved = await env.service.setConfig({ idleTimeoutMs: 600_000, maxLifetimeMs: 4 * 3_600_000 });
  assert.deepEqual(saved, { idleTimeoutMs: 600_000, maxLifetimeMs: 4 * 3_600_000 });
  assert.equal(env.records.length, 1);
  const [entry] = env.records;
  assert.equal(entry.action, 'session.config.update');
  assert.equal(entry.actorId, 'usr_ADMIN');
  assert.deepEqual(entry.oldValue, { idleMinutes: 30, maxHours: 8 });
  assert.deepEqual(entry.newValue, { idleMinutes: 10, maxHours: 4 });
});

test('R3 : une valeur invalide est refusée et n’est pas journalisée', async () => {
  const env = setup('admin');
  await assert.rejects(env.service.setConfig({ idleTimeoutMs: 10, maxLifetimeMs: 3_600_000 }), (error) => error.code === 'E_VALIDATION');
  assert.deepEqual(env.records, []);
  assert.equal(env.read().idleTimeoutMs, DEFAULT_IDLE_MS);
});

test('R3 : la lecture de la configuration reste possible pour l’Administrateur', () => {
  assert.deepEqual(setup('admin').service.getConfig(), { idleTimeoutMs: DEFAULT_IDLE_MS, maxLifetimeMs: DEFAULT_MAX_MS });
});
