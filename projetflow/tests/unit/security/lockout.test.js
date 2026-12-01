import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLockout, LOCKOUT_THRESHOLD } from '../../../src/security/lockout.js';
import { makeEnv } from '../../helpers/security.js';

async function setup() {
  const env = await makeEnv();
  return { env, lockout: env.lockout, clock: env.clock };
}

test('aucun verrouillage avant le seuil', async () => {
  const { lockout } = await setup();
  for (let i = 0; i < LOCKOUT_THRESHOLD - 1; i += 1) assert.equal((await lockout.fail('a')).locked, false);
  assert.equal((await lockout.check('a')).locked, false);
});

test('verrouillage progressif : 30 s, 1 min, 5 min, 15 min, 1 h', async () => {
  const { lockout, clock } = await setup();
  const expected = [30_000, 60_000, 300_000, 900_000, 3_600_000, 3_600_000];
  for (let i = 0; i < LOCKOUT_THRESHOLD - 1; i += 1) await lockout.fail('a');
  for (const delay of expected) {
    const res = await lockout.fail('a');
    assert.equal(res.locked, true);
    assert.equal(res.retryAfterMs, delay);
    clock.advance(delay);
    assert.equal((await lockout.check('a')).locked, false);
  }
});

test('le temps restant diminue avec l’horloge', async () => {
  const { lockout, clock } = await setup();
  for (let i = 0; i < LOCKOUT_THRESHOLD; i += 1) await lockout.fail('a');
  clock.advance(10_000);
  assert.equal((await lockout.check('a')).retryAfterMs, 20_000);
});

test('reset efface les échecs ; les identifiants sont indépendants', async () => {
  const { lockout } = await setup();
  for (let i = 0; i < LOCKOUT_THRESHOLD; i += 1) await lockout.fail('a');
  assert.equal((await lockout.check('b')).locked, false);
  await lockout.reset('a');
  assert.equal((await lockout.check('a')).locked, false);
});

test('les échecs anciens (> 24 h) sont oubliés', async () => {
  const { lockout, clock } = await setup();
  for (let i = 0; i < LOCKOUT_THRESHOLD - 1; i += 1) await lockout.fail('a');
  clock.advance(25 * 3_600_000);
  assert.equal((await lockout.fail('a')).locked, false);
});

test('createLockout exige un stockage', () => {
  assert.throws(() => createLockout({}), /kv/);
});
