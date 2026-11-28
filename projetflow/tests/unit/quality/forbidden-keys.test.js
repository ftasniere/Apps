import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvelope } from '../../../src/data/envelope.js';
import { parseBundle } from '../../../src/modules/settings/config.js';

const wrap = (collections) => JSON.stringify({ schemaVersion: 1, revision: 1, ...collections });

test('V5 : un fichier contenant une clé réservée est refusé (E_DATA_CORRUPT, nom du fichier)', () => {
  const hostile = [
    '{"schemaVersion":1,"projects":[{"id":"p1","__proto__":{"isAdmin":true}}]}',
    '{"schemaVersion":1,"__proto__":{"x":1},"projects":[]}',
    '{"schemaVersion":1,"projects":[{"id":"p1","meta":{"constructor":{"prototype":{"x":1}}}}]}',
    '{"schemaVersion":1,"projects":[{"id":"p1","prototype":1}]}',
  ];
  for (const text of hostile) {
    assert.throws(
      () => parseEnvelope(text, 'projects.json'),
      (error) => error.code === 'E_DATA_CORRUPT' && error.details?.file === 'projects.json',
      text,
    );
  }
});

test('V5 : un fichier ordinaire est inchangé (aucun faux positif sur des noms proches)', () => {
  const text = wrap({ projects: [{ id: 'p1', proto: 1, constructors: 2, prototypes: [3], name: '__proto__ dans un texte' }] });
  const parsed = parseEnvelope(text, 'projects.json');
  assert.equal(parsed.projects[0].name, '__proto__ dans un texte', 'seules les CLÉS sont refusées, pas les valeurs');
  assert.equal(Object.getPrototypeOf(parsed.projects[0]), Object.prototype);
});

test('V5 : l’import de configuration refuse aussi les clés réservées', async () => {
  const text = JSON.stringify({
    format: 'projetflow-config',
    version: 1,
    sections: { workflows: [{ id: 'a', __proto__: { x: 1 } }] },
  }).replace('"id":"a"', '"id":"a","__proto__":{"x":1}');
  await assert.rejects(
    parseBundle(text),
    (error) => error.code === 'E_VALIDATION' || error.code === 'E_BUNDLE_INVALID' || /illisible|invalide|clé/i.test(error.message),
  );
});
