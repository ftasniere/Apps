import { setupDom } from './setup-dom.js';
import { IDBFactory } from 'fake-indexeddb';
import { createApp } from '../../src/app.js';
import { makeClock, randomPassword, TEST_ITERATIONS } from './security.js';

export async function until(check, { timeout = 3000, label = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`Délai dépassé : ${label}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

export async function boot({ factory = new IDBFactory(), clock = makeClock(), hash = '' } = {}) {
  const win = setupDom();
  if (hash) win.location.hash = hash;
  const root = document.getElementById('app');
  const app = createApp({ root, win, idb: factory, iterations: TEST_ITERATIONS, now: () => clock.t });
  await app.start();
  return { win, root, app, factory, clock };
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
