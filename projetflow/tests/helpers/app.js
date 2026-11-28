import { setupDom } from './setup-dom.js';
import { IDBFactory } from 'fake-indexeddb';
import { createApp } from '../../src/app.js';
import { makeClock, randomPassword, TEST_ITERATIONS } from './security.js';
import { createMockFs } from './fs-mock.js';

export async function until(check, { timeout = 3000, label = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`Délai dépassé : ${label}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

export async function boot({ factory = new IDBFactory(), clock = makeClock(), hash = '', mockFs = createMockFs(), download } = {}) {
  const win = setupDom();
  if (hash) win.location.hash = hash;
  const root = document.getElementById('app');
  const app = createApp({
    root,
    win,
    idb: factory,
    iterations: TEST_ITERATIONS,
    now: () => clock.t,
    ui: { debounceMs: 0 },
    ...(download ? { download } : {}),
    onedrive: {
      fsApi: { showDirectoryPicker: mockFs.pickerCancelling() },
      reviveHandle: mockFs.reviveHandle,
      sleep: async () => {},
      pollMs: 0,
      retryDelaysMs: [],
    },
  });
  await app.start();
  return { win, root, app, factory, clock, mockFs };
}

export const dialog = () => document.querySelector('dialog[open]');
export const profileButton = (root) => root.querySelector('[data-action="open-profile"]');
export const menu = () => document.querySelector('[role="menu"]');

export function openMenu(root) {
  profileButton(root).click();
  return menu();
}

export function fill(scope, values) {
  for (const [name, value] of Object.entries(values)) {
    const el = scope.querySelector(`[name="${name}"]`);
    if (!el) throw new Error(`Champ introuvable : ${name}`);
    el.value = value;
  }
}

export const submit = (scope) => scope.querySelector('form').requestSubmit();

/** Crée l'administrateur via l'écran de première configuration. */
export async function bootstrapAdminViaUi({ root, app }, { login = 'admin.test', password = randomPassword() } = {}) {
  openMenu(root).querySelector('[data-profile="admin"]').click();
  const dlg = await until(dialog, { label: 'modale de première configuration' });
  fill(dlg, { login, displayName: 'Administrateur (test)', password, confirm: password });
  submit(dlg);
  await until(() => app.auth.state().profile === 'admin', { label: 'session administrateur' });
  return { login, password };
}

/** Dernière fenêtre modale ouverte (les modales peuvent s'empiler). */
export const topDialog = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? null;
export const syncLabelOf = (root) => root.querySelector('[data-role="sync-status"]').textContent.trim();

export function typeInto(el, value, eventName = 'input') {
  el.value = value;
  el.dispatchEvent(new window.Event(eventName, { bubbles: true }));
}
export const check = (el, on = true) => {
  el.checked = on;
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
};
export const clickEl = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

/** Administrateur connecté, dossier de données prêt (faux système de fichiers), personnes de test créées. */
export async function adminWithData(options = {}) {
  const env = await boot(options);
  await bootstrapAdminViaUi(env);
  const folder = env.mockFs.createRoot('ProjetFlow');
  env.app.onedrive.setPicker(env.mockFs.pickerReturning(folder));
  env.app.router.navigate('/parametres/emplacement');
  (await until(() => env.root.querySelector('[data-action="pick-folder"]'), { label: 'sélection du dossier' })).click();
  await until(() => env.app.onedrive.access.state() === 'ready', { label: 'accès prêt' });
  await until(() => env.root.querySelector('[data-role="sync-status"]')?.textContent.trim() === 'À jour', { label: 'indicateur à jour' });
  const service = env.app.projects.service;
  const { resource: manager } = await service.createResource({ displayName: 'Alex Exemple', title: 'Chef de projet' });
  const { resource: sponsor } = await service.createResource({ displayName: 'Sam Exemple', title: 'Directeur' });
  env.app.router.navigate('/');
  return { ...env, folder, manager, sponsor, service };
}

/** Bascule la session sur un autre profil (l'Administrateur doit être connecté). */
export async function switchRole(env, role) {
  const { app } = env;
  if (role === 'admin') return;
  if (role === 'manager') {
    const admin = app.auth.state().user;
    const { temporaryPassword } = await app.accounts.createAccount(
      { id: admin.id, roleId: 'admin' },
      { login: 'gest.test', displayName: 'Gestionnaire (test)', roleId: 'manager' },
    );
    await app.auth.logout();
    await app.auth.login({ roleId: 'manager', login: 'gest.test', password: temporaryPassword });
    await app.auth.changePassword(temporaryPassword, randomPassword());
  } else {
    await app.auth.logout();
  }
  await new Promise((r) => setTimeout(r, 15)); // fenêtre éventuelle de changement de mot de passe
  document.querySelectorAll('dialog').forEach((d) => d.remove());
}
