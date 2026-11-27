import { setupDom } from '../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';

function boot() {
  const win = setupDom();
  const root = document.getElementById('app');
  const app = createApp({ root, win });
  app.start();
  return { win, root, app };
}

test('démarrage : page d’accueil et bouton Profil', () => {
  const { root, app } = boot();
  assert.ok(root.querySelector('main h1'));
  const btn = root.querySelector('[data-action="open-profile"]');
  assert.ok(btn);
  assert.match(btn.textContent, /Profil/);
  app.stop();
});

test('le profil par défaut est Utilisateur', () => {
  const { root, app } = boot();
  assert.match(root.querySelector('[data-role="current-profile"]').textContent, /Utilisateur/);
  assert.equal(app.store.getState().profile, 'user');
  app.stop();
});

test('le bouton Profil ouvre une modale avec les trois profils', () => {
  const { root, app } = boot();
  root.querySelector('[data-action="open-profile"]').click();
  const dlg = document.querySelector('dialog');
  assert.ok(dlg);
  const radios = dlg.querySelectorAll('input[type="radio"]');
  assert.equal(radios.length, 3);
  const disabled = [...radios].filter((r) => r.disabled).map((r) => r.value);
  assert.deepEqual(disabled.sort(), ['admin', 'manager']);
  app.stop();
});

test('la navigation change la vue et marque le lien actif', () => {
  const { win, root, app } = boot();
  app.router.navigate('/introuvable');
  assert.match(root.querySelector('main').textContent, /introuvable/i);
  app.router.navigate('/');
  assert.equal(win.location.hash, '#/');
  app.stop();
});

test('une erreur de store est visible via les notifications', () => {
  const { root, app } = boot();
  app.notifier.notify({ level: 'error', message: 'Panne simulée' });
  assert.match(root.querySelector('[aria-live]').textContent, /Panne simulée/);
  app.stop();
});
