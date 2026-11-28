import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrateEnvelope, targetVersion } from '../../../src/data/migrations/index.js';
import { createEmptyEnvelope } from '../../../src/data/envelope.js';
import { PORTFOLIO_COLLECTIONS } from '../../../src/data/files.js';

const v1 = () => ({
  schemaVersion: 1,
  revision: 5,
  programs: [{ id: 'prg_1', name: 'Digital' }],
  directions: [{ id: 'dir_1', name: 'DSI' }],
  strategicObjectives: [],
  portfolioEntries: [{ id: 'ent_1', projectId: 'prj_1' }],
});

test('portfolio : version cible 2', () => assert.equal(targetVersion('portfolio'), 2));

test('migration v1 → v2 : collections ajoutées, données existantes intactes, révision inchangée', () => {
  const migrated = migrateEnvelope('portfolio', v1());
  assert.equal(migrated.schemaVersion, 2);
  for (const name of PORTFOLIO_COLLECTIONS) assert.ok(Array.isArray(migrated[name]), name);
  const bare = (items) => items.map(({ portfolioId: _p, ...rest }) => rest);
  assert.deepEqual(bare(migrated.programs), v1().programs);
  assert.deepEqual(bare(migrated.portfolioEntries), v1().portfolioEntries);
  assert.deepEqual(migrated.directions, v1().directions);
  assert.equal(migrated.revision, 5);
});

test('migration : idempotente, sans mutation de l’entrée', () => {
  const input = v1();
  const copy = JSON.stringify(input);
  const once = migrateEnvelope('portfolio', input);
  assert.equal(JSON.stringify(input), copy);
  assert.deepEqual(migrateEnvelope('portfolio', once), once);
});

test('programmes existants : rattachés à un portefeuille « Portefeuille principal » créé par la migration', () => {
  const migrated = migrateEnvelope('portfolio', v1());
  assert.equal(migrated.portfolios.length, 1);
  assert.equal(migrated.programs[0].portfolioId, migrated.portfolios[0].id);
  assert.equal(migrated.portfolioEntries[0].portfolioId, migrated.portfolios[0].id, 'les rattachements existants ne restent pas orphelins');
  const empty = migrateEnvelope('portfolio', {
    schemaVersion: 1,
    revision: 1,
    programs: [],
    directions: [],
    strategicObjectives: [],
    portfolioEntries: [],
  });
  assert.deepEqual(empty.portfolios, [], 'aucun portefeuille inutile quand il n’y a rien à rattacher');
});

test('un fichier plus récent est refusé ; un fichier neuf est en version 2', () => {
  assert.throws(
    () => migrateEnvelope('portfolio', { ...v1(), schemaVersion: 3 }),
    (e) => e.code === 'E_SCHEMA_NEWER',
  );
  assert.equal(createEmptyEnvelope('portfolio').schemaVersion, 2);
});

test('le schéma documenté décrit les collections et la version', () => {
  const schema = JSON.parse(readFileSync(new URL('../../../src/data/schemas/portfolio.schema.json', import.meta.url), 'utf8'));
  assert.equal(schema.properties.schemaVersion.const, 2);
  for (const name of PORTFOLIO_COLLECTIONS) assert.ok(schema.properties[name], name);
  for (const required of schema.required) assert.ok(required in createEmptyEnvelope('portfolio'), required);
});
