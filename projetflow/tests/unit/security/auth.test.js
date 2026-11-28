import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword } from '../../../src/security/crypto.js';
import { LOCKOUT_THRESHOLD } from '../../../src/security/lockout.js';
import { DEFAULT_IDLE_MS } from '../../../src/security/session.js';
import { makeEnv, seedAccount, actions, randomPassword } from '../../helpers/security.js';

const INVALID = 'Identifiant ou mot de passe incorrect.';

async function managerEnv() {
  const env = await makeEnv();
  const seeded = await seedAccount(env, { roleId: 'manager', login: 'gestionnaire.test', displayName: 'Gestionnaire (test)' });
  return { env, ...seeded };
}

const expectCode = (code) => (e) => e.code === code;

test('l’état initial est Utilisateur, sans identifiant', async () => {
  const { env } = await managerEnv();
  assert.deepEqual(env.auth.state(), { profile: 'user', user: null, mustChangePassword: false });
  assert.equal(env.auth.can('projects.read'), true);
  assert.equal(env.auth.can('projects.create'), false);
});

test('connexion valide : profil, session persistée, audit', async () => {
  const { env, account, password } = await managerEnv();
  const state = await env.auth.login({ roleId: 'manager', login: '  Gestionnaire.TEST ', password });
  assert.equal(state.profile, 'manager');
  assert.equal(state.user.id, account.id);
  assert.equal(state.user.passwordHash, undefined);
  assert.equal(env.session.current().userId, account.id);
  assert.equal((await env.kvs.session.get('current')).userId, account.id);
  assert.equal(env.auth.can('projects.create'), true);
  assert.equal(env.auth.can('users.manage'), false);
  assert.deepEqual(actions(env), ['login.success']);
});

test('connexion invalide : identifiant inconnu → même message, échec audité', async () => {
  const { env } = await managerEnv();
  await assert.rejects(
    () => env.auth.login({ roleId: 'manager', login: 'inconnu', password: randomPassword() }),
    (e) => e.code === 'E_AUTH_INVALID' && e.userMessage === INVALID,
  );
  assert.equal(env.auth.state().profile, 'user');
  assert.deepEqual(actions(env), ['login.failure']);
});

test('mot de passe incorrect : message identique, aucune session', async () => {
  const { env } = await managerEnv();
  await assert.rejects(
    () => env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password: randomPassword() }),
    (e) => e.userMessage === INVALID,
  );
  assert.equal(env.session.current(), null);
  assert.ok(!JSON.stringify(env.sink.list()).includes('passwordHash'));
});

test('rôle demandé différent du rôle du compte : refus générique', async () => {
  const { env, password } = await managerEnv();
  await assert.rejects(() => env.auth.login({ roleId: 'admin', login: 'gestionnaire.test', password }), expectCode('E_AUTH_INVALID'));
  await assert.rejects(() => env.auth.login({ roleId: 'user', login: 'gestionnaire.test', password }), expectCode('E_AUTH_INVALID'));
});

test('compte désactivé : refus générique', async () => {
  const { env, account, password } = await managerEnv();
  await env.accountStore.put({ ...account, status: 'disabled' });
  await assert.rejects(
    () => env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password }),
    (e) => e.userMessage === INVALID,
  );
});

test('verrouillage progressif après échecs répétés, même avec le bon mot de passe', async () => {
  const { env, password } = await managerEnv();
  for (let i = 0; i < LOCKOUT_THRESHOLD; i += 1) {
    await assert.rejects(
      () => env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password: randomPassword() }),
      expectCode('E_AUTH_INVALID'),
    );
  }
  await assert.rejects(
    () => env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password }),
    (e) => e.code === 'E_AUTH_LOCKED' && e.details.retryAfterMs === 30_000 && /30 secondes/.test(e.userMessage),
  );
  assert.ok(actions(env).includes('login.locked'));
  env.clock.advance(30_000);
  const state = await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  assert.equal(state.profile, 'manager');
});

test('un succès remet le compteur d’échecs à zéro', async () => {
  const { env, password } = await managerEnv();
  for (let i = 0; i < LOCKOUT_THRESHOLD - 1; i += 1)
    await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password: randomPassword() }).catch(() => {});
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  await env.auth.logout();
  await assert.rejects(
    () => env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password: randomPassword() }),
    expectCode('E_AUTH_INVALID'),
  );
});

test('déconnexion : retour Utilisateur, session supprimée, audit', async () => {
  const { env, password } = await managerEnv();
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  await env.auth.logout();
  assert.equal(env.auth.state().profile, 'user');
  assert.equal(env.session.current(), null);
  assert.equal(await env.kvs.session.get('current'), undefined);
  assert.deepEqual(actions(env), ['login.success', 'logout']);
});

test('expiration de session : retour Utilisateur, audit session.expired', async () => {
  const { env, password } = await managerEnv();
  const seen = [];
  env.auth.onChange((state, info) => seen.push(info.reason));
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  env.clock.advance(DEFAULT_IDLE_MS + 1);
  assert.equal(env.auth.can('projects.create'), false);
  assert.equal(env.auth.state().profile, 'user');
  await env.auth.idle();
  assert.equal(env.session.current(), null);
  assert.ok(actions(env).includes('session.expired'));
  assert.deepEqual(seen, ['login', 'expired']);
});

test('assertCan : refus E_FORBIDDEN, ou E_SESSION_EXPIRED si la session a expiré', async () => {
  const { env, password } = await managerEnv();
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  assert.throws(() => env.auth.assertCan('users.manage'), expectCode('E_FORBIDDEN'));
  assert.doesNotThrow(() => env.auth.assertCan('projects.update'));
  env.clock.advance(DEFAULT_IDLE_MS + 1);
  assert.throws(() => env.auth.assertCan('projects.update'), expectCode('E_SESSION_EXPIRED'));
});

test('l’activité repousse l’expiration par inactivité', async () => {
  const { env, password } = await managerEnv();
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  for (let i = 0; i < 4; i += 1) {
    env.clock.advance(DEFAULT_IDLE_MS - 60_000);
    await env.auth.noteActivity();
    assert.equal(env.auth.can('projects.update'), true);
  }
});

test('restore : la session est retrouvée après rechargement', async () => {
  const { env, password, account } = await managerEnv();
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  const env2 = await makeEnv({ factory: env.factory, clock: env.clock, accountStore: env.accountStore });
  const state = await env2.auth.restore();
  assert.equal(state.profile, 'manager');
  assert.equal(state.user.id, account.id);
});

test('restore : refus si la session a expiré, si le compte est désactivé ou si les identifiants ont changé', async () => {
  const { env, password, account } = await managerEnv();
  const reopen = () => makeEnv({ factory: env.factory, clock: env.clock, accountStore: env.accountStore });
  const relogin = async () => {
    await env.accountStore.put(account);
    await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  };

  await relogin();
  await env.accountStore.put({ ...account, credentialsVersion: 2 });
  assert.equal((await (await reopen()).auth.restore()).profile, 'user', 'identifiants changés');

  await relogin();
  await env.accountStore.put({ ...account, status: 'disabled' });
  assert.equal((await (await reopen()).auth.restore()).profile, 'user', 'compte désactivé');

  await relogin();
  env.clock.advance(DEFAULT_IDLE_MS + 1);
  assert.equal((await (await reopen()).auth.restore()).profile, 'user', 'session expirée');
});

test('le rôle effectif vient du compte, pas de la session (session falsifiée sans effet)', async () => {
  const { env, password, account } = await managerEnv();
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  const forged = { ...(await env.kvs.session.get('current')), roleId: 'admin', profile: 'admin' };
  await env.kvs.session.set('current', forged);
  const env2 = await makeEnv({ factory: env.factory, clock: env.clock, accountStore: env.accountStore });
  const state = await env2.auth.restore();
  assert.equal(state.profile, 'manager');
  assert.equal(state.user.id, account.id);
  assert.equal(env2.auth.can('users.manage'), false);
});

test('mot de passe temporaire : changement obligatoire, droits restreints jusque-là', async () => {
  const env = await makeEnv();
  const { account, password } = await seedAccount(env, {
    roleId: 'manager',
    login: 'temp.test',
    extra: { mustChangePassword: true, temporaryPasswordExpiresAt: new Date(Date.parse('2026-03-02T09:00:00Z') + 3_600_000).toISOString() },
  });
  const state = await env.auth.login({ roleId: 'manager', login: 'temp.test', password });
  assert.equal(state.mustChangePassword, true);
  assert.equal(env.auth.can('projects.create'), false);
  assert.equal(env.auth.can('account.change-own-password'), true);
  const next = randomPassword();
  const after = await env.auth.changePassword(password, next);
  assert.equal(after.mustChangePassword, false);
  assert.equal(env.auth.can('projects.create'), true);
  await env.auth.logout();
  assert.equal((await env.auth.login({ roleId: 'manager', login: 'temp.test', password: next })).profile, 'manager');
  assert.equal(account.id, env.auth.state().user.id);
});

test('mot de passe temporaire expiré : refus explicite seulement après vérification', async () => {
  const env = await makeEnv();
  const { password } = await seedAccount(env, {
    roleId: 'manager',
    login: 'temp.test',
    extra: { mustChangePassword: true, temporaryPasswordExpiresAt: new Date(Date.parse('2026-03-02T08:00:00Z')).toISOString() },
  });
  await assert.rejects(
    () => env.auth.login({ roleId: 'manager', login: 'temp.test', password: randomPassword() }),
    (e) => e.code === 'E_AUTH_INVALID',
  );
  await assert.rejects(
    () => env.auth.login({ roleId: 'manager', login: 'temp.test', password }),
    (e) => e.code === 'E_AUTH_TEMP_EXPIRED',
  );
});

test('réhachage transparent si le coût enregistré est trop faible', async () => {
  const env = await makeEnv();
  const { account, password } = await seedAccount(env, { roleId: 'manager', login: 'old.test' });
  await env.accountStore.put({ ...account, passwordHash: await hashPassword(password, { iterations: 500 }) });
  await env.auth.login({ roleId: 'manager', login: 'old.test', password });
  assert.equal((await env.accountStore.get(account.id)).passwordHash.iterations, env.iterations);
});

test('l’audit des événements de sécurité ne contient aucun secret', async () => {
  const { env, password } = await managerEnv();
  const wrong = randomPassword();
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password: wrong }).catch(() => {});
  await env.auth.login({ roleId: 'manager', login: 'gestionnaire.test', password });
  await env.auth.logout();
  const text = JSON.stringify(env.sink.list());
  assert.ok(!text.includes(wrong) && !text.includes(password));
  assert.deepEqual(actions(env), ['login.failure', 'login.success', 'logout']);
});
