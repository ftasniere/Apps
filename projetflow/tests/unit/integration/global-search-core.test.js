import { test } from 'node:test';
import assert from 'node:assert/strict';
import { highlightSegments, parseQuery, scoreFields, snippetSegments, termsOf } from '../../../src/core/global-search.js';
import { normalizeText } from '../../../src/core/text.js';

const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, normalizeText(v)]));
const W = { title: 8, body: 1 };

test('requête : ET implicite, OU, exclusion, expression exacte', () => {
  assert.equal(parseQuery('risque registre').groups.length, 2);
  assert.equal(parseQuery('risque OU registre').groups.length, 1);
  assert.deepEqual(parseQuery('risque -agile').exclude, ['agile']);
  assert.deepEqual(parseQuery('"plan de projet"').groups[0][0].terms, ['plan de projet']);
  assert.deepEqual(termsOf(parseQuery('Risque OU "Plan de projet" -agile')), ['risque', 'plan de projet']);
});

test('score : pondéré par champ, sans accent ni casse, exclusion et ET respectés', () => {
  const f = fields({ title: 'Registre des risques', body: 'Suivi mensuel du fournisseur' });
  assert.equal(scoreFields(f, parseQuery('REGISTRE'), W), 8);
  assert.equal(scoreFields(f, parseQuery('fournisseur'), W), 1);
  assert.equal(scoreFields(f, parseQuery('registre fournisseur'), W), 9);
  assert.equal(scoreFields(f, parseQuery('registre -fournisseur'), W), 0);
  assert.equal(scoreFields(f, parseQuery('registre absent'), W), 0);
  assert.equal(scoreFields(f, parseQuery('absent OU risques'), W), 8);
  assert.equal(scoreFields(f, parseQuery(''), W), 1);
});

test('mise en évidence : accents et casse ignorés, texte d’origine conservé, aucun HTML interprété', () => {
  assert.deepEqual(highlightSegments('Décision sur l’hébergeur', ['decision', 'hebergeur']), [
    { text: 'Décision', hit: true },
    { text: ' sur l’', hit: false },
    { text: 'hébergeur', hit: true },
  ]);
  const hostile = highlightSegments('<img src=x onerror=alert(1)> risque', ['risque']);
  assert.deepEqual(hostile.map((s) => s.text).join(''), '<img src=x onerror=alert(1)> risque');
  assert.equal(hostile.at(-1).hit, true);
  assert.deepEqual(highlightSegments('aucun', ['zzz']), [{ text: 'aucun', hit: false }]);
  // Chevauchements fusionnés.
  assert.deepEqual(highlightSegments('abcdef', ['abcd', 'cdef']), [{ text: 'abcdef', hit: true }]);
});

test('extrait : centré sur la première occurrence, tronqué avec des points de suspension', () => {
  const long = `${'mot '.repeat(40)}fournisseur critique ${'fin '.repeat(40)}`;
  const seg = snippetSegments(long, ['fournisseur'], 30);
  assert.equal(seg[0].text, '…');
  assert.equal(seg.at(-1).text, '…');
  assert.ok(seg.some((s) => s.hit && s.text === 'fournisseur'));
  assert.ok(seg.map((s) => s.text).join('').length < 90);
  assert.deepEqual(snippetSegments('court', ['zzz']), [{ text: 'court', hit: false }]);
  assert.deepEqual(snippetSegments('', ['a']), []);
});
