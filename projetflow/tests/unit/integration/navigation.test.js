import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeItem, breadcrumbs, groupMenu, isVisible } from '../../../src/core/navigation.js';
import { matchRoute } from '../../../src/core/router.js';

const routes = [
  { path: '/', title: 'Accueil' },
  { path: '/projets', title: 'Projets' },
  { path: '/projets/:id', title: 'Projet' },
  { path: '/projets/:id/gouvernance/:vue', title: 'Gouvernance' },
  { path: '/methodes', title: 'Boîte à outils méthodologique' },
  { path: '/methodes/:id', title: 'Fiche méthode' },
];

test('visibilité : droit et module actif requis ; sans droit ni module, l’entrée est toujours visible', () => {
  const ctx = { can: (p) => p === 'projects.read', enabled: (m) => m !== 'weather' };
  assert.equal(isVisible({ path: '/a' }, ctx), true);
  assert.equal(isVisible({ path: '/a', permission: 'projects.read' }, ctx), true);
  assert.equal(isVisible({ path: '/a', permission: 'users.manage' }, ctx), false);
  assert.equal(isVisible({ path: '/a', module: 'weather' }, ctx), false);
  assert.equal(isVisible({ path: '/a', module: 'documents' }, ctx), true);
});

test('menu : entrées hors groupe en tête, groupes dans l’ordre, groupes vides omis', () => {
  const m = groupMenu([
    { path: '/', label: 'Accueil' },
    { path: '/m', label: 'Méthodes', group: 'collaboration' },
    { path: '/p', label: 'Projets', group: 'pilotage' },
  ]);
  assert.deepEqual(
    m.top.map((i) => i.path),
    ['/'],
  );
  assert.deepEqual(
    m.groups.map((g) => g.id),
    ['pilotage', 'collaboration'],
  );
});

test('entrée active : la plus précise', () => {
  const items = [{ path: '/' }, { path: '/projets' }, { path: '/projets/tableau-de-bord' }];
  assert.equal(activeItem(items, '/projets/tableau-de-bord').path, '/projets/tableau-de-bord');
  assert.equal(activeItem(items, '/projets/prj_1/planning').path, '/projets');
  assert.equal(activeItem(items, '/ailleurs'), null);
});

test('fil d’Ariane : préfixes qui sont des routes, libellé d’objet remplaçable, page courante marquée', () => {
  assert.deepEqual(breadcrumbs('/', routes), [{ path: '/', label: 'Accueil', current: true }]);
  const c = breadcrumbs('/projets/prj_1/gouvernance/risques', routes, { '/projets/prj_1': 'Refonte du portail' });
  assert.deepEqual(
    c.map((x) => x.label),
    ['Accueil', 'Projets', 'Refonte du portail', 'Gouvernance'],
  );
  assert.deepEqual(
    c.map((x) => x.current),
    [false, false, false, true],
  );
  assert.equal(breadcrumbs('/methodes/mth_1', routes).at(-1).label, 'Fiche méthode');
  assert.deepEqual(
    breadcrumbs('/inconnu/x', routes).map((x) => x.label),
    ['Accueil'],
  );
});

test('correspondance de route : paramètres décodés', () => {
  assert.deepEqual(matchRoute(routes, '/projets/a%20b').params, { id: 'a b' });
  assert.equal(matchRoute(routes, '/nope'), null);
});
