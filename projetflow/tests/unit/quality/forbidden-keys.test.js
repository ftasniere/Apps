import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvelope } from '../../../src/data/envelope.js';
import { parseBundle } from '../../../src/modules/settings/config.js';

test('V5 : un fichier contenant la clé __proto__ est refusé (E_DATA_CORRUPT, nom du fichier), à toute profondeur', () => {
  const hostile = [
    '{"schemaVersion":1,"projects":[{"id":"p1","__proto__":{"isAdmin":true}}]}',
    '{"schemaVersion":1,"__proto__":{"x":1},"projects":[]}',
    '{"schemaVersion":1,"projects":[{"id":"p1","meta":{"deep":{"__proto__":{"x":1}}}}]}',
  ];
  for (const text of hostile) {
    assert.throws(
      () => parseEnvelope(text, 'projects.json'),
      (error) => error.code === 'E_DATA_CORRUPT' && error.details?.file === 'projects.json',
      text,
    );
  }
});

test('R1 : « constructor » et « prototype » restent des clés légitimes (champs personnalisés) : le fichier reste lisible', () => {
  const text = JSON.stringify({
    schemaVersion: 1,
    projects: [{ id: 'p1', custom: { constructor: 'x', prototype: 'y', cost_center: 'z' } }],
  });
  const parsed = parseEnvelope(text, 'projects.json');
  assert.deepEqual(Object.keys(parsed.projects[0].custom).sort(), ['constructor', 'cost_center', 'prototype']);
  assert.equal(Object.getPrototypeOf(parsed.projects[0].custom), Object.prototype, 'le prototype de l’objet n’est pas modifié');
  // Une fusion (Object.assign) d'un objet lu ne change jamais le prototype de la cible.
  const target = Object.assign({}, parsed.projects[0].custom);
  assert.equal(Object.getPrototypeOf(target), Object.prototype);
});

test('V5 : un fichier ordinaire est inchangé (aucun faux positif sur des noms proches ni sur des valeurs)', () => {
  const text = JSON.stringify({
    schemaVersion: 1,
    projects: [{ id: 'p1', proto: 1, constructors: 2, prototypes: [3], name: '__proto__ dans un texte' }],
  });
  const parsed = parseEnvelope(text, 'projects.json');
  assert.equal(parsed.projects[0].name, '__proto__ dans un texte', 'seules les CLÉS sont refusées, pas les valeurs');
  assert.equal(Object.getPrototypeOf(parsed.projects[0]), Object.prototype);
});

test('V5 : l’import de configuration refuse aussi la clé __proto__', async () => {
  const text = '{"format":"projetflow-config","version":1,"sections":{"workflows":[{"id":"a","__proto__":{"x":1}}]}}';
  await assert.rejects(parseBundle(text), (error) => /illisible|invalide|clé/i.test(error.message));
});
