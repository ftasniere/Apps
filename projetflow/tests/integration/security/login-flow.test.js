import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, until, dialog, menu, openMenu, profileButton, fill, submit, bootstrapAdminViaUi } from '../../helpers/app.js';
import { randomPassword } from '../../helpers/security.js';

const flush = () => new Promise((r) => setTimeout(r, 20));

test('l’Utilisateur accède à la consultation sans identifiant', async () => {
  const { root, app } = await boot();
  assert.equal(app.auth.state().profile, 'user');
  assert.equal(dialog(), null);
  assert.match(root.querySelector('[data-role="current-profile"]').textContent, /Utilisateur/);
  assert.equal(app.auth.can('projects.read'), true);
  app.stop();
});

test('le bouton Profil ouvre un menu avec les trois profils', async () => {
  const { root, app } = await boot();
  const m = openMenu(root);
  const items = [...m.querySelectorAll('[role="menuitemradio"]')];
  assert.deepEqual(
    items.map((i) => i.textContent.trim()),
    ['Utilisateur', 'Gestionnaire', 'Administrateur'],
  );
  assert.equal(items[0].getAttribute('aria-checked'), 'true');
  assert.equal(profileButton(root).getAttribute('aria-expanded'), 'true');
  app.stop();
});

test('navigation clavier du menu : flèches, Échap et restitution du focus', async () => {
  const { root, app } = await boot();
  const btn = profileButton(root);
  btn.focus();
  const m = openMenu(root);
  const items = [...m.querySelectorAll('[role^="menuitem"]')];
  assert.equal(document.activeElement, items[0]);
  items[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(document.activeElement, items[1]);
  items[1].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  assert.equal(document.activeElement, items.at(-1));
  items.at(-1).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(document.activeElement, items[0]);
  items[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(menu(), null);
  assert.equal(document.activeElement, btn);
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  app.stop();
});

test('première configuration : création de l’administrateur, session et audit', async () => {
  const env = await boot();
  const { root, app } = env;
  openMenu(root).querySelector('[data-profile="admin"]').click();
  const dlg = await until(dialog);
  assert.match(dlg.textContent, /Première configuration/);
  // mot de passe faible refusé
  fill(dlg, { login: 'admin.test', displayName: 'Admin (test)', password: 'a'.repeat(5), confirm: 'a'.repeat(5) });
  submit(dlg);
  await until(() => dlg.querySelector('[role="alert"]')?.textContent.includes('12 caractères'));
  assert.equal(app.auth.state().profile, 'user');
  const pw = randomPassword();
  fill(dlg, { password: pw, confirm: pw });
  submit(dlg);
  await until(() => app.auth.state().profile === 'admin', { label: 'session administrateur' });
  await until(() => dialog() === null, { label: 'fermeture de la modale' });
  assert.match(root.querySelector('[data-role="current-profile"]').textContent, /Administrateur/);
  const audit = await app.audit.listAsync();
  const actions = audit.map((e) => e.action);
  assert.ok(actions.includes('account.create') && actions.includes('login.success'));
  app.stop();
});

test('le Gestionnaire doit s’authentifier : erreur générique puis succès et changement obligatoire du mot de passe', async () => {
  const env = await boot();
  const { root, app } = env;
  await bootstrapAdminViaUi(env);
  const admin = app.auth.state().user;
  const { temporaryPassword } = await app.accounts.createAccount(
    { id: admin.id, roleId: 'admin' },
    { login: 'gest.test', displayName: 'Gestionnaire (test)', roleId: 'manager' },
  );
  await app.auth.logout();
  assert.equal(app.auth.state().profile, 'user');

  openMenu(root).querySelector('[data-profile="manager"]').click();
  let dlg = await until(dialog, { label: 'modale de connexion' });
  assert.match(dlg.querySelector('h2').textContent, /Gestionnaire/);
  assert.equal(dlg.querySelector('input[name="password"]').type, 'password');
  fill(dlg, { login: 'gest.test', password: randomPassword() });
  submit(dlg);
  await until(() => dlg.querySelector('[role="alert"]')?.textContent.includes('Identifiant ou mot de passe incorrect.'));
  assert.equal(app.auth.state().profile, 'user');
  assert.equal(dlg.querySelector('input[name="password"]').value, '', 'le champ mot de passe est vidé après échec');

  fill(dlg, { login: 'gest.test', password: temporaryPassword });
  submit(dlg);
  await until(() => app.auth.state().profile === 'manager');
  dlg = await until(() => dialog()?.textContent.includes('Nouveau mot de passe') && dialog(), { label: 'changement obligatoire' });
  // Échap n'ferme pas la modale obligatoire
  dlg.dispatchEvent(new window.Event('cancel', { cancelable: true }));
  assert.ok(dialog());
  const next = randomPassword();
  fill(dlg, { current: temporaryPassword, next, confirm: next });
  submit(dlg);
  await until(() => !app.auth.state().mustChangePassword);
  assert.equal(dialog(), null);
  assert.equal(app.auth.can('projects.create'), true);
  assert.equal(app.auth.can('users.manage'), false);
  app.stop();
});

test('déconnexion depuis le menu et retour au profil Utilisateur', async () => {
  const env = await boot();
  const { root, app } = env;
  await bootstrapAdminViaUi(env);
  openMenu(root).querySelector('[data-action="logout"]').click();
  await until(() => app.auth.state().profile === 'user');
  assert.match(root.querySelector('[data-role="current-profile"]').textContent, /Utilisateur/);
  const actions = (await app.audit.listAsync()).map((e) => e.action);
  assert.ok(actions.includes('logout'));
  app.stop();
});

test('la session persiste dans IndexedDB après rechargement', async () => {
  const env1 = await boot();
  await bootstrapAdminViaUi(env1);
  env1.app.stop();
  await flush();
  const env2 = await boot({ factory: env1.factory, clock: env1.clock });
  assert.equal(env2.app.auth.state().profile, 'admin');
  assert.match(env2.root.querySelector('[data-role="current-profile"]').textContent, /Administrateur/);
  env2.app.stop();
});

test('l’expiration automatique ramène à Utilisateur et prévient', async () => {
  const env = await boot();
  await bootstrapAdminViaUi(env);
  env.clock.advance(31 * 60_000);
  env.app.auth.checkExpiry();
  await until(() => env.app.auth.state().profile === 'user');
  assert.match(env.root.querySelector('[aria-live]').textContent, /session a expiré/);
  env.app.stop();
});
