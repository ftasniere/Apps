import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPasswordPolicy } from '../../../src/security/accounts.js';
import { verifyPassword } from '../../../src/security/crypto.js';
import { makeEnv, seedAccount, actorOf, actions, randomPassword } from '../../helpers/security.js';

const HOUR = 3_600_000;

async function withAdmin() {
  const env = await makeEnv();
  const { account } = await seedAccount(env, { roleId: 'admin', login: 'admin.test' });
  return { env, admin: actorOf(account) };
}

test('politique : 12 caractères minimum, différent de l’identifiant', () => {
  assert.equal(checkPasswordPolicy(randomPassword(), 'x').length, 0);
  assert.ok(checkPasswordPolicy('a'.repeat(5), 'x').length > 0);
  assert.ok(checkPasswordPolicy('Mon.Login.Test', 'mon.login.test').length > 0);
});

test('première configuration : possible seulement sans administrateur actif', async () => {
  const env = await makeEnv();
  assert.equal(await env.accounts.needsBootstrap(), true);
  const pw = randomPassword();
  const account = await env.accounts.bootstrapAdmin({ login: 'admin.initial', displayName: 'Admin (test)', password: pw });
  assert.equal(account.roleId, 'admin');
  assert.equal(await env.accounts.needsBootstrap(), false);
  await assert.rejects(
    () => env.accounts.bootstrapAdmin({ login: 'autre', displayName: 'X', password: randomPassword() }),
    (e) => e.code === 'E_FORBIDDEN',
  );
  assert.ok(actions(env).includes('account.create'));
});

test('première configuration : mot de passe faible refusé', async () => {
  const env = await makeEnv();
  await assert.rejects(
    () => env.accounts.bootstrapAdmin({ login: 'admin', displayName: 'A', password: 'a'.repeat(5) }),
    (e) => e.code === 'E_VALIDATION',
  );
  assert.equal(await env.accounts.needsBootstrap(), true);
});

test('seul l’Administrateur gère les comptes (refus Gestionnaire et Utilisateur)', async () => {
  const { env } = await withAdmin();
  const { account: mgr } = await seedAccount(env, { roleId: 'manager', login: 'gest.test' });
  for (const actor of [actorOf(mgr), { id: null, roleId: 'user' }]) {
    await assert.rejects(
      () => env.accounts.createAccount(actor, { login: 'x.y', displayName: 'X', roleId: 'manager' }),
      (e) => e.code === 'E_FORBIDDEN',
    );
    await assert.rejects(
      () => env.accounts.listAccounts(actor),
      (e) => e.code === 'E_FORBIDDEN',
    );
    await assert.rejects(
      () => env.accounts.resetPassword(actor, mgr.id),
      (e) => e.code === 'E_FORBIDDEN',
    );
    await assert.rejects(
      () => env.accounts.setRole(actor, mgr.id, 'admin'),
      (e) => e.code === 'E_FORBIDDEN',
    );
  }
});

test('création : mot de passe temporaire affiché une fois, stocké haché uniquement', async () => {
  const { env, admin } = await withAdmin();
  const { account, temporaryPassword } = await env.accounts.createAccount(admin, {
    login: 'Nouveau.Gest',
    displayName: 'Nouveau (test)',
    roleId: 'manager',
  });
  assert.equal(account.login, 'nouveau.gest');
  assert.equal(account.mustChangePassword, true);
  assert.equal(account.passwordHash, undefined, 'la vue publique n’expose pas le hachage');
  const stored = await env.accountStore.get(account.id);
  assert.equal(await verifyPassword(temporaryPassword, stored.passwordHash), true);
  assert.ok(!JSON.stringify(stored).includes(temporaryPassword));
  assert.ok(!JSON.stringify(env.sink.list()).includes(temporaryPassword));
  assert.ok(Date.parse(stored.temporaryPasswordExpiresAt) - env.now() === 24 * HOUR);
});

test('création : identifiant dupliqué ou rôle invalide refusés', async () => {
  const { env, admin } = await withAdmin();
  await assert.rejects(
    () => env.accounts.createAccount(admin, { login: 'ADMIN.test', displayName: 'X', roleId: 'manager' }),
    (e) => e.code === 'E_DUPLICATE_LOGIN',
  );
  await assert.rejects(
    () => env.accounts.createAccount(admin, { login: 'ok.ok', displayName: 'X', roleId: 'user' }),
    (e) => e.code === 'E_VALIDATION',
  );
});

test('changement de rôle audité (ancienne et nouvelle valeur), version des identifiants incrémentée', async () => {
  const { env, admin } = await withAdmin();
  const { account } = await seedAccount(env, { roleId: 'manager', login: 'gest.test' });
  const updated = await env.accounts.setRole(admin, account.id, 'admin');
  assert.equal(updated.roleId, 'admin');
  const entry = env.sink.list().find((e) => e.action === 'role.change');
  assert.deepEqual(
    [entry.oldValue, entry.newValue, entry.objectId, entry.actorId],
    [{ roleId: 'manager' }, { roleId: 'admin' }, account.id, admin.id],
  );
  assert.equal((await env.accountStore.get(account.id)).credentialsVersion, 2);
});

test('le dernier administrateur actif ne peut être ni rétrogradé ni désactivé', async () => {
  const { env, admin } = await withAdmin();
  await assert.rejects(
    () => env.accounts.setRole(admin, admin.id, 'manager'),
    (e) => e.code === 'E_LAST_ADMIN',
  );
  await assert.rejects(
    () => env.accounts.setStatus(admin, admin.id, 'disabled'),
    (e) => e.code === 'E_LAST_ADMIN',
  );
});

test('désactivation / réactivation auditées', async () => {
  const { env, admin } = await withAdmin();
  const { account } = await seedAccount(env, { roleId: 'manager', login: 'gest.test' });
  assert.equal((await env.accounts.setStatus(admin, account.id, 'disabled')).status, 'disabled');
  assert.equal((await env.accounts.setStatus(admin, account.id, 'active')).status, 'active');
  assert.equal(actions(env).filter((a) => a === 'account.disable').length, 1);
  assert.equal(actions(env).filter((a) => a === 'account.enable').length, 1);
});

test('réinitialisation : nouveau mot de passe temporaire, ancien invalide, audit sans secret', async () => {
  const { env, admin } = await withAdmin();
  const { account, password } = await seedAccount(env, { roleId: 'manager', login: 'gest.test' });
  const { temporaryPassword } = await env.accounts.resetPassword(admin, account.id);
  const stored = await env.accountStore.get(account.id);
  assert.equal(await verifyPassword(password, stored.passwordHash), false);
  assert.equal(await verifyPassword(temporaryPassword, stored.passwordHash), true);
  assert.equal(stored.mustChangePassword, true);
  assert.equal(stored.credentialsVersion, 2);
  assert.ok(actions(env).includes('password.reset'));
  assert.ok(!JSON.stringify(env.sink.list()).includes(temporaryPassword));
});

test('changement du propre mot de passe : vérifie l’actuel et applique la politique', async () => {
  const { env } = await withAdmin();
  const { account, password } = await seedAccount(env, { roleId: 'manager', login: 'gest.test', extra: { mustChangePassword: true } });
  const actor = actorOf(account);
  const next = randomPassword();
  await assert.rejects(
    () => env.accounts.changeOwnPassword(actor, randomPassword(), next),
    (e) => e.code === 'E_AUTH_INVALID',
  );
  await assert.rejects(
    () => env.accounts.changeOwnPassword(actor, password, 'a'.repeat(5)),
    (e) => e.code === 'E_VALIDATION',
  );
  await env.accounts.changeOwnPassword(actor, password, next);
  const stored = await env.accountStore.get(account.id);
  assert.equal(await verifyPassword(next, stored.passwordHash), true);
  assert.equal(stored.mustChangePassword, false);
  assert.ok(actions(env).includes('password.change'));
});

test('un profil Utilisateur ne peut pas changer de mot de passe', async () => {
  const { env } = await withAdmin();
  await assert.rejects(
    () => env.accounts.changeOwnPassword({ id: null, roleId: 'user' }, 'a', 'b'),
    (e) => e.code === 'E_FORBIDDEN',
  );
});
