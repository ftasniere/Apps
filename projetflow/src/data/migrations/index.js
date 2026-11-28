/**
 * Migrations de schéma, par fichier de données. Chaque migration est une fonction PURE (copie, jamais de mutation),
 * idempotente, de la version N vers N+1. Elles s'appliquent en mémoire à la lecture ; le fichier n'est réécrit
 * (en version cible) qu'à la prochaine écriture. Un fichier plus récent que l'application est refusé.
 */
import { AppError } from '../../core/errors.js';
import { schemaVersionOf } from '../files.js';
import { migrateSettingsV1ToV2 } from './settings-v1-to-v2.js';
import { migratePortfolioV1ToV2 } from './portfolio-v1-to-v2.js';
import { migrateDecisionsV1ToV2 } from './decisions-v1-to-v2.js';
import { migrateDocumentsV1ToV2 } from './documents-v1-to-v2.js';
import { migrateResourcesV1ToV2 } from './resources-v1-to-v2.js';

export const MIGRATIONS = Object.freeze({
  settings: Object.freeze([{ from: 1, to: 2, migrate: migrateSettingsV1ToV2 }]),
  portfolio: Object.freeze([{ from: 1, to: 2, migrate: migratePortfolioV1ToV2 }]),
  decisions: Object.freeze([{ from: 1, to: 2, migrate: migrateDecisionsV1ToV2 }]),
  documents: Object.freeze([{ from: 1, to: 2, migrate: migrateDocumentsV1ToV2 }]),
  resources: Object.freeze([{ from: 1, to: 2, migrate: migrateResourcesV1ToV2 }]),
});

export const targetVersion = schemaVersionOf;

export function migrateEnvelope(domain, envelope) {
  const target = schemaVersionOf(domain);
  if (envelope.schemaVersion > target) {
    throw new AppError(
      'E_SCHEMA_NEWER',
      'Ces données proviennent d’une version plus récente de ProjetFlow : veuillez mettre à jour l’application (le fichier n’a pas été modifié).',
    );
  }
  let current = envelope;
  for (const step of MIGRATIONS[domain] ?? []) {
    if (current.schemaVersion === step.from) current = { ...step.migrate(current), schemaVersion: step.to };
  }
  return current;
}
