import '../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { icon, ICON_NAMES } from '../../src/ui/icons/icons.js';

const REQUIRED = [
  'accueil',
  'portefeuille',
  'projet',
  'planning',
  'gantt',
  'pert',
  'taches',
  'risque',
  'budget',
  'ressources',
  'documents',
  'decision',
  'parametres',
  'profil',
  'nuage',
  'cadenas',
  'export',
  'recherche',
  'cloche',
  'menu',
  // Documentation projet
  'etoile',
  'etoile-pleine',
  'grille',
  'liste',
  'lien',
  'historique',
  'signature',
];

test('les pictogrammes requis existent (base + documentation projet)', () => {
  for (const name of REQUIRED) assert.ok(ICON_NAMES.includes(name), name);
  assert.equal(ICON_NAMES.length, REQUIRED.length);
});

test('une icône décorative est masquée aux technologies d’assistance', () => {
  const svg = icon('projet');
  assert.equal(svg.tagName.toLowerCase(), 'svg');
  assert.equal(svg.getAttribute('aria-hidden'), 'true');
  assert.equal(svg.getAttribute('focusable'), 'false');
  assert.equal(svg.getAttribute('role'), null);
});

test('une icône porteuse de sens expose role img et un titre', () => {
  for (const name of ICON_NAMES) {
    const svg = icon(name, { title: `Titre ${name}` });
    assert.equal(svg.getAttribute('role'), 'img');
    assert.equal(svg.querySelector('title').textContent, `Titre ${name}`);
    assert.equal(svg.getAttribute('aria-labelledby'), svg.querySelector('title').id);
    assert.equal(svg.getAttribute('aria-hidden'), null);
  }
});

test('chaque icône utilise currentColor et a un viewBox', () => {
  for (const name of ICON_NAMES) {
    const svg = icon(name);
    assert.equal(svg.getAttribute('viewBox'), '0 0 24 24');
    assert.equal(svg.getAttribute('stroke'), 'currentColor');
  }
});

test('un nom inconnu lève une erreur explicite', () => {
  assert.throws(() => icon('nope'), /inconnue/);
});
