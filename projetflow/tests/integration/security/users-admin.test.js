import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, until, dialog, fill, submit, bootstrapAdminViaUi } from '../../helpers/app.js';

async function openUsersPage(env) {
  env.app.router.navigate('/parametres/utilisateurs');
  const table = await until(() => env.root.querySelector('main table'), { label: 'tableau des comptes' });
  return table;
}
const row = (root, login) => [...root.querySelectorAll('main tbody tr')].find((tr) => tr.textContent.includes(login));

test('l’Administrateur crée un compte : mot de passe temporaire affiché une fois, jamais dans le DOM ensuite', async () => {
  const env = await boot();
  await bootstrapAdminViaUi(env, { login: 'admin.test' });
  await openUsersPage(env);

  [...env.root.querySelectorAll('main button')].find((b) => /Nouveau compte/.test(b.textContent)).click();
  const dlg = await until(() => dialog()?.querySelector('[name="roleId"]') && dialog(), { label: 'formulaire de compte' });
  fill(dlg, { login: 'gest.test', displayName: 'Gestionnaire (test)', roleId: 'manager' });
  submit(dlg);
  const shown = await until(() => dialog()?.querySelector('code'), { label: 'mot de passe temporaire' });
  const temp = shown.textContent;
  assert.equal(temp.length, 16);
  dialog().querySelector('button[data-action="close"]').click();
  assert.equal(dialog(), null);
  await until(() => row(env.root, 'gest.test'));
  assert.ok(!document.body.textContent.includes(temp));
  assert.match(row(env.root, 'gest.test').textContent, /Gestionnaire/);

  const stored = JSON.stringify(await env.app.accountStore.list());
  assert.ok(!stored.includes(temp), 'le mot de passe temporaire n’est pas stocké en clair');
  env.app.stop();
});

test('réinitialisation, changement de rôle et désactivation via l’interface, avec audit', async () => {
  const env = await boot();
  await bootstrapAdminViaUi(env);
  const admin = env.app.auth.state().user;
  await env.app.accounts.createAccount(
    { id: admin.id, roleId: 'admin' },
    { login: 'gest.test', displayName: 'Gestionnaire (test)', roleId: 'manager' },
  );
  await openUsersPage(env);
  await until(() => row(env.root, 'gest.test'));

  const act = (label) => [...row(env.root, 'gest.test').querySelectorAll('button')].find((b) => b.textContent.includes(label)).click();

  act('Réinitialiser');
  const reset = await until(() => dialog()?.querySelector('code'));
  assert.equal(reset.textContent.length, 16);
  dialog().querySelector('button[data-action="close"]').click();

  act('Désactiver');
  await until(() => /Désactivé/.test(row(env.root, 'gest.test').textContent));

  const select = row(env.root, 'gest.test').querySelector('select');
  select.value = 'admin';
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
  await until(() => /Administrateur/.test(row(env.root, 'gest.test').querySelector('td:nth-child(3)').textContent));

  const audit = (await env.app.audit.listAsync()).map((e) => e.action);
  for (const a of ['password.reset', 'account.disable', 'role.change']) assert.ok(audit.includes(a), a);
  env.app.stop();
});

test('la durée de session est configurable par l’Administrateur', async () => {
  const env = await boot();
  await bootstrapAdminViaUi(env);
  await openUsersPage(env);
  const form = env.root.querySelector('form[data-form="session-config"]');
  fill(form, { idleMinutes: '10', maxHours: '4' });
  form.requestSubmit();
  await until(() => env.app.session.getConfig().idleTimeoutMs === 600_000);
  assert.equal(env.app.session.getConfig().maxLifetimeMs, 4 * 3_600_000);
  // R3 : le réglage est journalisé (avant / après) par le service.
  for (let i = 0; i < 200 && !(await env.app.audit.listAsync()).some((e) => e.action === 'session.config.update'); i += 1)
    await new Promise((r) => setTimeout(r, 10));
  const entry = (await env.app.audit.listAsync()).find((e) => e.action === 'session.config.update');
  assert.deepEqual(entry.newValue, { idleMinutes: 10, maxHours: 4 });
  assert.deepEqual(entry.oldValue, { idleMinutes: 30, maxHours: 8 });
  env.app.stop();
});
