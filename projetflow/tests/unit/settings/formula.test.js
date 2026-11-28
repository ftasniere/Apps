import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFormula, evaluateFormula, formulaCycles } from '../../../src/modules/settings/formula.js';

const calc = (text, values = {}) => {
  const parsed = parseFormula(text);
  assert.ok(parsed.ok, parsed.error);
  return evaluateFormula(parsed.ast, values);
};

test('opérations, priorités et parenthèses', () => {
  assert.equal(calc('1 + 2 * 3').value, 7);
  assert.equal(calc('(1 + 2) * 3').value, 9);
  assert.equal(calc('10 / 4').value, 2.5);
  assert.equal(calc('-3 + 5').value, 2);
  assert.equal(calc('2 * -3').value, -6);
  assert.equal(calc('1,5 + 1').value, 2.5, 'virgule décimale française acceptée');
});

test('références à des champs [clé]', () => {
  assert.equal(calc('[prix] * [quantite]', { prix: 12.5, quantite: 4 }).value, 50);
  assert.deepEqual(parseFormula('[a] + [b] * [a]').refs, ['a', 'b']);
});

test('référence manquante ou non numérique : résultat vide (pas d’erreur)', () => {
  assert.deepEqual(calc('[a] + 1', {}), { value: null });
  assert.deepEqual(calc('[a] + 1', { a: '' }), { value: null });
  assert.deepEqual(calc('[a] + 1', { a: 'texte' }), { value: null });
  assert.equal(calc('[a] + 1', { a: '5' }).value, 6, 'un nombre saisi en texte est converti');
});

test('division par zéro : erreur explicite, jamais Infinity', () => {
  const r = calc('1 / [a]', { a: 0 });
  assert.equal(r.value, null);
  assert.match(r.error, /division par zéro/i);
});

test('fonctions : si, somme, min, max, arrondi', () => {
  assert.equal(calc('si([a] > 10, 1, 0)', { a: 11 }).value, 1);
  assert.equal(calc('si([a] > 10, 1, 0)', { a: 5 }).value, 0);
  assert.equal(calc('si([a] = 5, [b], 0)', { a: 5, b: 9 }).value, 9);
  assert.equal(calc('si([a] <> 5, 1, 2)', { a: 5 }).value, 2);
  assert.equal(calc('si([a] >= 5, 1, 2)', { a: 5 }).value, 1);
  assert.equal(calc('somme([a], [b], 10)', { a: 1, b: 2 }).value, 13);
  assert.equal(calc('min(3, [a], 8)', { a: 2 }).value, 2);
  assert.equal(calc('max(3, [a], 8)', { a: 20 }).value, 20);
  assert.equal(calc('arrondi(10 / 3, 2)').value, 3.33);
  assert.equal(calc('arrondi(2.5)').value, 3);
});

test('syntaxe invalide : message clair avec position', () => {
  for (const bad of ['1 +', '(1 + 2', '1 + * 2', 'si(1, 2)', 'inconnue(1)', '[a', '1 2', '', '   ']) {
    const r = parseFormula(bad);
    assert.equal(r.ok, false, bad);
    assert.ok(r.error.length > 5, bad);
  }
});

test('sécurité : aucun JavaScript, aucun accès aux objets du langage', () => {
  for (const evil of [
    'alert(1)',
    'constructor',
    '[a].constructor',
    'globalThis',
    'process.exit()',
    '1; 2',
    '`x`',
    '"x"',
    'a.b',
    '__proto__',
    '[__proto__]',
    '1 + ({}).x',
  ]) {
    assert.equal(parseFormula(evil).ok, false, evil);
  }
  assert.equal(parseFormula('[a'.repeat(1)).ok, false);
  assert.equal(parseFormula(`1${' + 1'.repeat(200)}`).ok, false, 'longueur limitée');
  assert.equal(parseFormula(`${'('.repeat(40)}1${')'.repeat(40)}`).ok, false, 'profondeur limitée');
});

test('cycles entre champs formule détectés', () => {
  const fields = [
    { key: 'a', type: 'formula', expression: '[b] + 1' },
    { key: 'b', type: 'formula', expression: '[c] * 2' },
    { key: 'c', type: 'formula', expression: '[a]' },
    { key: 'd', type: 'formula', expression: '[x] + 1' },
    { key: 'x', type: 'number' },
  ];
  assert.deepEqual(formulaCycles(fields), ['a', 'b', 'c']);
  assert.deepEqual(formulaCycles(fields.filter((f) => f.key === 'd' || f.key === 'x')), []);
  assert.deepEqual(formulaCycles([{ key: 'z', type: 'formula', expression: '[z] + 1' }]), ['z']);
});
