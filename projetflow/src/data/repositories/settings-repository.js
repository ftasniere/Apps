/**
 * Dépôt de configuration (settings.json) : instantané de toutes les collections et transactions en UNE écriture.
 * `permission` précise le droit exigé pour chaque transaction (Administrateur par défaut ; droits limités du Gestionnaire).
 */
import { SETTINGS_COLLECTIONS } from '../files.js';
import { createDomainRepository } from './domain-repository.js';

export const createSettingsRepository = (shared) =>
  createDomainRepository({
    ...shared,
    domain: 'settings',
    collections: [...SETTINGS_COLLECTIONS],
    writePermission: 'settings.global.update',
  });
