import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  needsRehash,
  generateTemporaryPassword,
  randomToken,
  PBKDF2_ITERATIONS,
} from '../../../src/security/crypto.js';
import { randomPassword } from '../../helpers/security.js';

test('le coût PBKDF2 par défaut respecte la recommandation OWASP (≥ 600 000)', async () => {
  assert.ok(PBKDF2_ITERATIONS >= 600_000);
  const record = await hashPassword(randomPassword());
  assert.equal(record.iterations, PBKDF2_ITERATIONS);
});

test('le hachage ne contient jamais le mot de passe en clair', async () => {
  const pw = randomPassword();
  const record = await hashPassword(pw, { iterations: 1000 });
  assert.equal(record.algo, 'pbkdf2-sha256');
  assert.ok(!JSON.stringify(record).includes(pw));
  assert.ok(record.salt && record.hash);
});

test('un sel unique par hachage', async () => {
  const pw = randomPassword();
  const [a, b] = await Promise.all([hashPassword(pw, { iterations: 1000 }), hashPassword(pw, { iterations: 1000 })]);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.hash, b.hash);
});

test('verifyPassword accepte le bon mot de passe et refuse le mauvais', async () => {
  const pw = randomPassword();
  const record = await hashPassword(pw, { iterations: 1000 });
  assert.equal(await verifyPassword(pw, record), true);
  assert.equal(await verifyPassword(randomPassword(), record), false);
  assert.equal(await verifyPassword('', record), false);
});

test('verifyPassword refuse un enregistrement invalide ou d’algorithme inconnu', async () => {
  assert.equal(await verifyPassword('x', null), false);
  assert.equal(await verifyPassword('x', { algo: 'md5', iterations: 1, salt: 'AA==', hash: 'AA==' }), false);
});

test('needsRehash détecte un coût insuffisant', async () => {
  const record = await hashPassword(randomPassword(), { iterations: 1000 });
  assert.equal(needsRehash(record, 1000), false);
  assert.equal(needsRehash(record, 2000), true);
});

test('mot de passe temporaire : longueur, alphabet sans ambiguïté, unicité', () => {
  const set = new Set(Array.from({ length: 200 }, () => generateTemporaryPassword()));
  assert.equal(set.size, 200);
  for (const pw of set) {
    assert.equal(pw.length, 16);
    assert.match(pw, /^[A-HJ-NP-Za-km-z2-9]+$/);
  }
});

test('randomToken : hexadécimal, unique', () => {
  assert.match(randomToken(), /^[0-9a-f]{32}$/);
  assert.notEqual(randomToken(), randomToken());
});
