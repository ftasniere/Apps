/**
 * V1 — LIMITES DOCUMENTÉES (docs/security-review.md). Application sans serveur : les rôles ne sont pas une frontière de sécurité face à
 * quelqu'un qui contrôle le navigateur. Ces tests affirment le comportement ACTUEL pour qu'il ne change pas sans décision : si une vraie
 * barrière serveur est introduite un jour, ils doivent échouer et être remplacés. Données fictives, mots de passe générés à l'exécution.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, bootstrapAdminViaUi, until, openMenu, dialog } from '../../helpers/app.js';
import { openLocalDb, localStores } from '../../../src/core/idb.js';
import { hashPassword } from '../../../src/security/crypto.js';
import { randomPassword, TEST_ITERATIONS } from '../../helpers/security.js';
import { ROLES_LIMIT_NOTICE } from '../../../src/security/notice.js';

async function adminThenLogout() {
  const first = await boot();
  await bootstrapAdminViaUi(first, { login: 'admin.limite' });
  await first.app.auth.logout();
  first.app.stop();
  const kvs = localStores(await openLocalDb(first.factory));
  const [account] = await kvs.accounts.values();
  return { first, kvs, account };
}

test('S1 (limite documentée) : une session écrite dans IndexedDB est restaurée sans mot de passe', async () => {
  const { first, kvs, account } = await adminThenLogout();
  await kvs.session.set('current', {
    sessionId: 'forgee',
    userId: account.id,
    credentialsVersion: account.credentialsVersion,
    issuedAt: first.clock.t,
    lastActivityAt: first.clock.t,
  });
  const second = await boot({ factory: first.factory, clock: first.clock });
  assert.equal(
    second.app.auth.state().profile,
    'admin',
    'V1 : l’accès à IndexedDB suffit ; seul le partage du dossier OneDrive protège les données',
  );
  second.app.stop();
});

test('S2 (limite documentée) : remplacer le hachage du compte dans IndexedDB permet de se connecter', async () => {
  const { first, kvs, account } = await adminThenLogout();
  const chosen = randomPassword();
  await kvs.accounts.set(account.id, { ...account, passwordHash: await hashPassword(chosen, { iterations: TEST_ITERATIONS }) });
  const second = await boot({ factory: first.factory, clock: first.clock });
  await second.app.auth.login({ roleId: 'admin', login: 'admin.limite', password: chosen });
  assert.equal(second.app.auth.state().profile, 'admin');
  second.app.stop();
});

test('C-A : l’avertissement « les rôles ne protègent pas les données » est affiché à la première configuration', async () => {
  const env = await boot();
  openMenu(env.root).querySelector('[data-profile="admin"]').click();
  const dlg = await until(dialog);
  assert.ok(dlg.textContent.includes(ROLES_LIMIT_NOTICE), 'avertissement dans la fenêtre de première configuration');
  env.app.stop();
});

test('C-A : l’avertissement est affiché sur la page « Emplacement des données » (rôle d’alerte, pas seulement une info)', async () => {
  const env = await boot();
  await bootstrapAdminViaUi(env, { login: 'admin.limite' });
  env.app.router.navigate('/parametres/emplacement');
  const main = env.root.querySelector('main');
  await until(() => main.textContent.includes(ROLES_LIMIT_NOTICE), { label: 'avertissement' });
  assert.match(main.textContent, /lecture seule/i);
  env.app.stop();
});
