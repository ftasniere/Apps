import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSessionManager, DEFAULT_IDLE_MS, DEFAULT_MAX_MS, LIMITS } from '../../../src/security/session.js';
import { makeEnv } from '../../helpers/security.js';

const MIN = 60_000;
const ALLOWED = ['sessionId', 'userId', 'credentialsVersion', 'issuedAt', 'lastActivityAt'];

test('la session est persistée dans IndexedDB, sans aucune donnée sensible', async () => {
  const env = await makeEnv();
  const rec = await env.session.start({ userId: 'usr_A', credentialsVersion: 3 });
  const stored = await env.kvs.session.get('current');
  assert.deepEqual(stored, rec);
  assert.deepEqual(Object.keys(stored).sort(), [...ALLOWED].sort());
  assert.match(stored.sessionId, /^[0-9a-f]{32}$/);
});

test('restore relit la session après « rechargement »', async () => {
  const env = await makeEnv();
  await env.session.start({ userId: 'usr_A', credentialsVersion: 1 });
  const env2 = await makeEnv({ factory: env.factory, clock: env.clock });
  assert.equal(env2.session.current(), null);
  const restored = await env2.session.restore();
  assert.equal(restored.userId, 'usr_A');
  assert.equal(env2.session.status(), 'active');
});

test('expiration par inactivité', async () => {
  const env = await makeEnv();
  await env.session.start({ userId: 'u', credentialsVersion: 1 });
  env.clock.advance(DEFAULT_IDLE_MS - 1);
  assert.equal(env.session.status(), 'active');
  env.clock.advance(2);
  assert.equal(env.session.status(), 'expired');
});

test('touch repousse l’inactivité mais pas la durée maximale', async () => {
  const env = await makeEnv();
  await env.session.start({ userId: 'u', credentialsVersion: 1 });
  const steps = Math.ceil(DEFAULT_MAX_MS / (DEFAULT_IDLE_MS / 2));
  let status = 'active';
  for (let i = 0; i < steps + 2 && status === 'active'; i += 1) {
    env.clock.advance(DEFAULT_IDLE_MS / 2);
    status = env.session.status();
    if (status === 'active') await env.session.touch();
  }
  assert.equal(status, 'expired');
  assert.ok(env.clock.t - env.session.current().issuedAt >= DEFAULT_MAX_MS);
});

test('end supprime la session de la mémoire et d’IndexedDB', async () => {
  const env = await makeEnv();
  await env.session.start({ userId: 'u', credentialsVersion: 1 });
  await env.session.end();
  assert.equal(env.session.current(), null);
  assert.equal(env.session.status(), 'none');
  assert.equal(await env.kvs.session.get('current'), undefined);
});

test('durées configurables, bornées et persistées dans les préférences', async () => {
  const env = await makeEnv();
  await env.session.setConfig({ idleTimeoutMs: 5 * MIN, maxLifetimeMs: 2 * 3_600_000 });
  assert.deepEqual(env.session.getConfig(), { idleTimeoutMs: 5 * MIN, maxLifetimeMs: 2 * 3_600_000 });
  await assert.rejects(() => env.session.setConfig({ idleTimeoutMs: 1000, maxLifetimeMs: 3_600_000 }), /entre/);
  await assert.rejects(() => env.session.setConfig({ idleTimeoutMs: 5 * MIN, maxLifetimeMs: LIMITS.maxMs + 1 }), /entre/);
  const env2 = await makeEnv({ factory: env.factory, clock: env.clock });
  await env2.session.loadConfig();
  assert.equal(env2.session.getConfig().idleTimeoutMs, 5 * MIN);
  await env2.session.start({ userId: 'u', credentialsVersion: 1 });
  env2.clock.advance(5 * MIN + 1);
  assert.equal(env2.session.status(), 'expired');
});

test('createSessionManager exige les stockages', () => {
  assert.throws(() => createSessionManager({}), /kv/);
});
