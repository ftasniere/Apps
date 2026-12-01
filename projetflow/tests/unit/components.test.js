import '../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { button } from '../../src/ui/components/button.js';
import { card } from '../../src/ui/components/card.js';
import { badge } from '../../src/ui/components/badge.js';
import { alert } from '../../src/ui/components/alert.js';
import { field } from '../../src/ui/components/field.js';
import { table } from '../../src/ui/components/table.js';
import { tabs } from '../../src/ui/components/tabs.js';
import { modal } from '../../src/ui/components/modal.js';

test('button : variante, type et icône', () => {
  const b = button({ label: 'Valider', variant: 'primary', icon: 'cadenas' });
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.type, 'button');
  assert.ok(b.classList.contains('btn', 'btn--primary'));
  assert.ok(b.classList.contains('btn--primary'));
  assert.ok(b.querySelector('svg'));
  assert.equal(b.textContent.trim(), 'Valider');
});

test('button : désactivé et gestionnaire de clic', () => {
  let clicks = 0;
  const b = button({ label: 'X', onClick: () => clicks++ });
  b.click();
  assert.equal(clicks, 1);
  assert.equal(button({ label: 'Y', disabled: true }).disabled, true);
});

test('card : titre et contenu', () => {
  const c = card({ title: 'Titre', children: ['Corps'] });
  assert.ok(c.classList.contains('card'));
  assert.equal(c.querySelector('.card__title').textContent, 'Titre');
  assert.match(c.textContent, /Corps/);
});

test('badge : tonalité', () => {
  const b = badge({ label: 'OK', tone: 'success' });
  assert.ok(b.classList.contains('badge--success'));
  assert.equal(b.textContent, 'OK');
});

test('alert : role selon la gravité', () => {
  assert.equal(alert({ level: 'error', message: 'Oups' }).getAttribute('role'), 'alert');
  assert.equal(alert({ level: 'info', message: 'Info' }).getAttribute('role'), 'status');
});

test('field : libellé associé, aide et erreur', () => {
  const f = field({ label: 'Nom', name: 'nom', hint: 'Aide', error: 'Requis' });
  const input = f.querySelector('input');
  const label = f.querySelector('label');
  assert.equal(label.htmlFor, input.id);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.ok(input.getAttribute('aria-describedby').split(' ').length === 2);
});

test('table : en-têtes, lignes et légende', () => {
  const t = table({
    caption: 'Liste',
    columns: [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ],
    rows: [
      { a: 1, b: 2 },
      { a: 3, b: 4 },
    ],
  });
  assert.equal(t.querySelectorAll('thead th').length, 2);
  assert.equal(t.querySelectorAll('tbody tr').length, 2);
  assert.equal(t.querySelector('caption').textContent, 'Liste');
  assert.equal(t.querySelector('thead th').getAttribute('scope'), 'col');
});

test('table : message pour état vide', () => {
  const t = table({ columns: [{ key: 'a', label: 'A' }], rows: [], emptyText: 'Rien' });
  assert.match(t.textContent, /Rien/);
});

test('tabs : roles ARIA et changement d’onglet', () => {
  const t = tabs({
    label: 'Sections',
    items: [
      { id: 'a', label: 'A', content: 'contenu A' },
      { id: 'b', label: 'B', content: 'contenu B' },
    ],
  });
  const triggers = t.querySelectorAll('[role="tab"]');
  assert.equal(triggers.length, 2);
  assert.equal(triggers[0].getAttribute('aria-selected'), 'true');
  triggers[1].click();
  assert.equal(triggers[1].getAttribute('aria-selected'), 'true');
  assert.equal(t.querySelector('[role="tabpanel"]:not([hidden])').textContent, 'contenu B');
});

test('modal : dialog étiqueté, fermeture', () => {
  const m = modal({ title: 'Profil', children: ['x'] });
  assert.equal(m.element.tagName, 'DIALOG');
  assert.equal(m.element.getAttribute('aria-labelledby'), m.element.querySelector('h2').id);
  document.body.append(m.element);
  m.close();
  assert.equal(document.body.contains(m.element), false);
});
