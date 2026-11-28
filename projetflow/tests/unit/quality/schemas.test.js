import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { DATA_FILES, DOMAINS, schemaVersionOf } from '../../../src/data/files.js';
import { createEmptyEnvelope } from '../../../src/data/envelope.js';
import { MIGRATIONS, migrateEnvelope } from '../../../src/data/migrations/index.js';

const schemaOf = (domain) => JSON.parse(readFileSync(new URL(`../../../src/data/schemas/${domain}.schema.json`, import.meta.url), 'utf8'));

test('chaque fichier de données a un schéma documenté, à la version cible, qui décrit toutes ses collections', () => {
  for (const domain of DOMAINS) {
    const path = new URL(`../../../src/data/schemas/${domain}.schema.json`, import.meta.url);
    assert.ok(existsSync(path), `schéma manquant : ${domain}`);
    const schema = schemaOf(domain);
    assert.equal(schema.properties.schemaVersion.const, schemaVersionOf(domain), `${domain} : version`);
    for (const key of ['schemaVersion', 'revision', 'updatedAt', 'updatedBy', 'contentHash'])
      assert.ok(schema.properties[key], `${domain} : ${key}`);
    for (const name of DATA_FILES[domain].collections) assert.ok(schema.properties[name], `${domain} : collection ${name}`);
  }
});

test('un fichier neuf porte toutes les propriétés obligatoires de son schéma', () => {
  for (const domain of DOMAINS)
    for (const required of schemaOf(domain).required ?? []) assert.ok(required in createEmptyEnvelope(domain), `${domain} : ${required}`);
});

test('chaque version cible supérieure à 1 est atteignable par une chaîne de migrations sans trou', () => {
  for (const domain of DOMAINS) {
    const target = schemaVersionOf(domain);
    const steps = MIGRATIONS[domain] ?? [];
    for (let v = 1; v < target; v += 1)
      assert.ok(
        steps.some((s) => s.from === v && s.to === v + 1),
        `${domain} : migration v${v} → v${v + 1} manquante`,
      );
  }
});

test('decisions : migration v1 → v2 (réunions et acquittements d’alertes), données intactes, idempotente', () => {
  assert.equal(schemaVersionOf('decisions'), 2);
  const v1 = { schemaVersion: 1, revision: 4, decisions: [{ id: 'dec_1', subject: 'S' }], changeRequests: [{ id: 'chg_1' }] };
  const copy = JSON.stringify(v1);
  const migrated = migrateEnvelope('decisions', v1);
  assert.equal(JSON.stringify(v1), copy, 'entrée non modifiée');
  assert.deepEqual([migrated.schemaVersion, migrated.revision, migrated.meetings, migrated.alertAcks], [2, 4, [], []]);
  assert.deepEqual([migrated.decisions, migrated.changeRequests], [v1.decisions, v1.changeRequests]);
  assert.deepEqual(migrateEnvelope('decisions', migrated), migrated);
  assert.equal(
    migrateEnvelope('decisions', { ...v1, meetings: [{ id: 'mtg_1' }] }).meetings.length,
    1,
    'un fichier déjà complété est conservé',
  );
});

test('decisions : un fichier plus récent est refusé', () => {
  assert.throws(
    () => migrateEnvelope('decisions', { schemaVersion: 3, decisions: [] }),
    (e) => e.code === 'E_SCHEMA_NEWER',
  );
});

test('une migration ne masque jamais une collection invalide (elle est conservée telle quelle pour être détectée)', () => {
  for (const [domain, key] of [
    ['decisions', 'decisions'],
    ['portfolio', 'programs'],
    ['settings', 'holidays'],
  ]) {
    const migrated = migrateEnvelope(domain, {
      schemaVersion: 1,
      revision: 1,
      [key]: 'oups',
      ...(domain === 'settings' ? { customFields: [] } : {}),
    });
    assert.equal(migrated[key], 'oups', `${domain}.${key}`);
  }
});
