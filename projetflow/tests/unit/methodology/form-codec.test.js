import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blocksToEditable,
  csv,
  parseBlocks,
  parseLinks,
  parseReferences,
  parseRoles,
  parseSteps,
  stepsToEditable,
} from '../../../src/ui/components/methodology-form-codec.js';

test('blocs : titre, remarque, liste et paragraphes ; aller-retour sans perte', () => {
  const text = '# Titre\n\nUn paragraphe\nsur deux lignes\n\n- un\n- deux\n\n> À retenir';
  const blocks = parseBlocks(text);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['heading', 'paragraph', 'list', 'note'],
  );
  assert.deepEqual(blocks[2].items, ['un', 'deux']);
  assert.deepEqual(parseBlocks(blocksToEditable(blocks)), blocks);
  assert.deepEqual(parseBlocks('  \n\n '), []);
});
test('le HTML saisi reste du texte (jamais interprété)', () => {
  const [block] = parseBlocks('<script>alert(1)</script>');
  assert.deepEqual(block, { type: 'paragraph', text: '<script>alert(1)</script>' });
});
test('étapes : identifiants conservés par position, description facultative', () => {
  const steps = parseSteps('Identifier | Atelier\nÉvaluer', [{ id: 'keep' }]);
  assert.deepEqual(steps, [
    { id: 'keep', title: 'Identifier', description: 'Atelier' },
    { id: 'st2', title: 'Évaluer', description: '' },
  ]);
  assert.equal(stepsToEditable(steps), 'Identifier | Atelier\nÉvaluer');
});
test('rôles, références, liens et listes séparées par des virgules', () => {
  assert.deepEqual(parseRoles('Chef de projet | Tient le registre'), [{ role: 'Chef de projet', responsibility: 'Tient le registre' }]);
  assert.deepEqual(parseReferences('pmbok | Chapitre 11 | https://a.test\nagile | Guide'), [
    { standard: 'pmbok', reference: 'Chapitre 11', url: 'https://a.test' },
    { standard: 'agile', reference: 'Guide' },
  ]);
  assert.deepEqual(parseLinks('Guide | https://a.test'), [{ title: 'Guide', url: 'https://a.test', kind: 'resource' }]);
  assert.deepEqual(csv('a, b;a\nc'), ['a', 'b', 'c']);
});
