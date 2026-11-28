import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, openMenu } from '../helpers/app.js';

test('démarrage : page d’accueil et bouton Profil', async () => {
  const { root, app } = await boot();
  assert.ok(root.querySelector('main h1'));
  const btn = root.querySelector('[data-action="open-profile"]');
  assert.ok(btn);
  assert.match(btn.textContent, /Profil/);
  app.stop();
});

test('le profil par défaut est Utilisateur', async () => {
  const { root, app } = await boot();
  assert.match(root.querySelector('[data-role="current-profile"]').textContent, /Utilisateur/);
  assert.equal(app.store.getState().profile, 'user');
  app.stop();
});

test('le menu Profil propose les trois profils, Utilisateur étant coché', async () => {
  const { root, app } = await boot();
  const radios = openMenu(root).querySelectorAll('[role="menuitemradio"]');
  assert.equal(radios.length, 3);
  assert.deepEqual(
    [...radios].map((r) => r.getAttribute('aria-checked')),
    ['true', 'false', 'false'],
  );
  app.stop();
});

test('la navigation change la vue et marque le lien actif', async () => {
  const { win, root, app } = await boot();
  app.router.navigate('/introuvable');
  assert.match(root.querySelector('main').textContent, /introuvable/i);
  app.router.navigate('/');
  assert.equal(win.location.hash, '#/');
  assert.equal(root.querySelector('a[data-path="/"]').getAttribute('aria-current'), 'page');
  app.stop();
});

test('une erreur de store est visible via les notifications', async () => {
  const { root, app } = await boot();
  app.notifier.notify({ level: 'error', message: 'Panne simulée' });
  assert.match(root.querySelector('[aria-live]').textContent, /Panne simulée/);
  app.stop();
});

test('sans IndexedDB, l’application démarre avec un avertissement', async () => {
  const { setupDom } = await import('../helpers/setup-dom.js');
  const { createApp } = await import('../../src/app.js');
  const win = setupDom();
  const app = createApp({ root: document.getElementById('app'), win, idb: null, iterations: 1000 });
  const warn = console.warn;
  console.warn = () => {};
  try {
    await app.start();
    await new Promise((r) => setTimeout(r, 20));
  } finally {
    console.warn = warn;
  }
  assert.match(document.body.textContent, /Stockage local indisponible/);
  assert.equal(app.auth.state().profile, 'user');
  app.stop();
});
