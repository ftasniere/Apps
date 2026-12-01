import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, until, bootstrapAdminViaUi } from '../../helpers/app.js';
import { randomPassword } from '../../helpers/security.js';

const USERS_ROUTE = '/parametres/utilisateurs';
const link = (root) => root.querySelector(`a[data-path="${USERS_ROUTE}"]`);

test('Utilisateur : route d’administration bloquée, redirection et message', async () => {
  const { root, win, app } = await boot();
  assert.equal(link(root).hidden, true);
  app.router.navigate(USERS_ROUTE);
  assert.equal(win.location.hash, '#/');
  assert.match(root.querySelector('[aria-live]').textContent, /Accès refusé/);
  assert.equal(root.querySelector('main h1').textContent, 'Bienvenue dans ProjetFlow');
  app.stop();
});

test('Gestionnaire : route d’administration bloquée', async () => {
  const env = await boot();
  const { root, win, app } = env;
  await bootstrapAdminViaUi(env);
  const admin = app.auth.state().user;
  const { temporaryPassword } = await app.accounts.createAccount(
    { id: admin.id, roleId: 'admin' },
    { login: 'gest.test', displayName: 'Gest (test)', roleId: 'manager' },
  );
  await app.auth.logout();
  await app.auth.login({ roleId: 'manager', login: 'gest.test', password: temporaryPassword });
  await app.auth.changePassword(temporaryPassword, randomPassword());
  assert.equal(link(root).hidden, true);
  app.router.navigate(USERS_ROUTE);
  assert.equal(win.location.hash, '#/');
  app.stop();
});

test('Administrateur : route accessible, lien visible ; la déconnexion expulse de la page', async () => {
  const env = await boot();
  const { root, win, app } = env;
  await bootstrapAdminViaUi(env);
  assert.equal(link(root).hidden, false);
  app.router.navigate(USERS_ROUTE);
  assert.equal(win.location.hash, `#${USERS_ROUTE}`);
  await until(() => root.querySelector('main h1')?.textContent === 'Utilisateurs');
  await app.auth.logout();
  assert.equal(win.location.hash, '#/');
  assert.equal(link(root).hidden, true);
  app.stop();
});

test('lien direct : refusé en Utilisateur, accepté après restauration d’une session Administrateur', async () => {
  const anonymous = await boot({ hash: USERS_ROUTE });
  assert.equal(anonymous.win.location.hash, '#/');
  anonymous.app.stop();

  const env = await boot();
  await bootstrapAdminViaUi(env);
  env.app.stop();
  const reopened = await boot({ factory: env.factory, clock: env.clock, hash: USERS_ROUTE });
  assert.equal(reopened.win.location.hash, `#${USERS_ROUTE}`);
  await until(() => reopened.root.querySelector('main h1')?.textContent === 'Utilisateurs');
  reopened.app.stop();
});
