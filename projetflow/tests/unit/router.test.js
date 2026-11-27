import { setupDom } from '../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../../src/core/router.js';

function setup() {
  const win = setupDom();
  const outlet = document.createElement('main');
  const view = (text) => () => {
    const el = document.createElement('p');
    el.textContent = text;
    return el;
  };
  const router = createRouter({
    win,
    outlet,
    routes: [
      { path: '/', title: 'Accueil', render: view('vue-accueil') },
      { path: '/projets/:id', title: 'Projet', render: (ctx) => view(`projet-${ctx.params.id}`)() },
    ],
    notFound: { title: 'Introuvable', render: view('vue-404') },
  });
  return { win, outlet, router };
}

test('affiche la vue de la route courante au démarrage', () => {
  const { outlet, router } = setup();
  router.start();
  assert.equal(outlet.textContent, 'vue-accueil');
  assert.equal(router.current().path, '/');
  router.stop();
});

test('navigate change le hash et la vue', () => {
  const { win, outlet, router } = setup();
  router.start();
  router.navigate('/projets/42');
  assert.equal(win.location.hash, '#/projets/42');
  assert.equal(outlet.textContent, 'projet-42');
  router.stop();
});

test('réagit à un changement de hash externe', async () => {
  const { win, outlet, router } = setup();
  router.start();
  win.location.hash = '#/projets/7';
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(outlet.textContent, 'projet-7');
  router.stop();
});

test('affiche la vue 404 pour une route inconnue', () => {
  const { outlet, router } = setup();
  router.start();
  router.navigate('/inconnue');
  assert.equal(outlet.textContent, 'vue-404');
  router.stop();
});

test('met à jour le titre du document et notifie les écouteurs', () => {
  const { router } = setup();
  const seen = [];
  router.onChange((route) => seen.push(route.path));
  router.start();
  router.navigate('/projets/1');
  assert.equal(document.title, 'Projet – ProjetFlow');
  assert.deepEqual(seen, ['/', '/projets/:id']);
  router.stop();
});

test('une garde peut bloquer ou rediriger une navigation', () => {
  const win = setupDom();
  const outlet = document.createElement('main');
  const router = createRouter({
    win,
    outlet,
    routes: [
      { path: '/', title: 'A', render: () => document.createTextNode('A') },
      { path: '/secret', title: 'S', guard: () => '/', render: () => document.createTextNode('S') },
    ],
    notFound: { title: '404', render: () => document.createTextNode('404') },
  });
  router.start();
  router.navigate('/secret');
  assert.equal(outlet.textContent, 'A');
  assert.equal(win.location.hash, '#/');
  router.stop();
});
