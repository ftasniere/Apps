import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildDocx, crc32, readStoredZip } from '../../../src/modules/documents/docx-writer.js';

const blocks = [
  { type: 'h1', text: 'Charte <du> projet & co' },
  { type: 'p', text: 'Paragraphe avec accents éàù et « guillemets ».' },
  { type: 'li', text: 'Premier point' },
  { type: 'li', text: 'Second point' },
];

test('CRC-32 conforme (valeur de référence « 123456789 » = CBF43926)', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('le DOCX est une archive ZIP valide avec les parties OOXML obligatoires et des sommes de contrôle exactes', () => {
  const bytes = buildDocx(blocks, { title: 'Charte', author: 'ProjetFlow' });
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04], 'signature ZIP');
  const files = readStoredZip(bytes);
  assert.deepEqual(Object.keys(files).sort(), [
    '[Content_Types].xml',
    '_rels/.rels',
    'docProps/core.xml',
    'word/_rels/document.xml.rels',
    'word/document.xml',
    'word/numbering.xml',
    'word/styles.xml',
  ]);
  for (const [name, content] of Object.entries(files)) assert.ok(content.length > 0, name);
});

test('document.xml : XML bien formé, texte échappé, titres et puces, aucune exécution', () => {
  const files = readStoredZip(buildDocx(blocks, { title: 'Charte' }));
  const text = (name) => new TextDecoder().decode(files[name]);
  for (const name of Object.keys(files)) {
    const dom = new JSDOM(text(name), { contentType: 'application/xml' });
    assert.equal(dom.window.document.querySelector('parsererror'), null, `${name} : XML mal formé`);
  }
  const xml = text('word/document.xml');
  assert.match(xml, /Charte &lt;du&gt; projet &amp; co/);
  assert.match(xml, /w:pStyle w:val="Heading1"/);
  assert.equal((xml.match(/<w:numPr>/g) ?? []).length, 2, 'deux puces');
  assert.doesNotMatch(xml, /<script|macro|vbaProject/i);
  assert.match(text('[Content_Types].xml'), /wordprocessingml\.document\.main\+xml/);
});

test('les caractères de contrôle XML invalides sont supprimés (document toujours ouvrable)', () => {
  const xml = new TextDecoder().decode(
    readStoredZip(buildDocx([{ type: 'p', text: 'a\u0000b\u000bc' }], { title: 't' }))['word/document.xml'],
  );
  assert.match(xml, /abc/);
});
