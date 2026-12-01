import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSafeLink, safeHref } from '../../../src/core/safe-link.js';

test('liens autorisés : http et https seulement', () => {
  assert.equal(isSafeLink('https://exemple.test/doc?a=1#x'), true);
  assert.equal(isSafeLink('http://exemple.test'), true);
});

test('liens refusés : schémas exécutables ou locaux, valeurs vides ou malformées', () => {
  for (const bad of [
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'file:///etc/passwd',
    'blob:https://x/1',
    '//exemple.test',
    '/chemin',
    'exemple.test',
    '',
    undefined,
    null,
    42,
    {},
  ]) {
    assert.equal(isSafeLink(bad), false, String(bad));
  }
});

test('safeHref : l’adresse normalisée ou undefined', () => {
  assert.equal(safeHref('https://exemple.test/a b'), 'https://exemple.test/a%20b');
  assert.equal(safeHref('javascript:alert(1)'), undefined);
});
