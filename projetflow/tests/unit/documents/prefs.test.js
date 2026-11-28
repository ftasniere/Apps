import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocumentPrefs } from '../../../src/modules/documents/document-prefs.js';

const memoryKv = () => {
  const map = new Map();
  return { get: async (k) => map.get(k), set: async (k, v) => map.set(k, structuredClone(v)), size: () => map.size };
};
const authAs = (id) => ({ state: () => ({ user: id ? { id } : null }) });

test('favoris : bascule, persistance par personne, jamais partagés entre comptes', async () => {
  const kv = memoryKv();
  const alex = createDocumentPrefs({ kv, auth: authAs('usr_A') });
  assert.equal(await alex.toggleFavorite('doc_1'), true);
  assert.equal(await alex.isFavorite('doc_1'), true);
  assert.deepEqual(await createDocumentPrefs({ kv, auth: authAs('usr_B') }).favorites(), []);
  assert.equal(await alex.toggleFavorite('doc_1'), false);
  assert.deepEqual(await alex.favorites(), []);
});

test('récents : plus récent d’abord, sans doublon, bornés à 12', async () => {
  const prefs = createDocumentPrefs({ kv: memoryKv(), auth: authAs(null) });
  for (let i = 0; i < 15; i += 1) await prefs.noteViewed(`doc_${i}`);
  await prefs.noteViewed('doc_10');
  const recent = await prefs.recent();
  assert.equal(recent.length, 12);
  assert.deepEqual(recent.slice(0, 2), ['doc_10', 'doc_14']);
  assert.equal(new Set(recent).size, 12);
});
