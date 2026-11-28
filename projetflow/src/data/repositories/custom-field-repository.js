/** Dépôt des définitions de champs personnalisés (settings.json › customFields), réservé à l'Administrateur en écriture. */
import { createRepository } from './base-repository.js';

export function createCustomFieldRepository({ engine, assertCan, actorId, now }) {
  return createRepository({
    domain: 'settings',
    collection: 'customFields',
    prefix: 'cfd',
    engine,
    assertCan,
    actorId,
    now,
    permissions: { read: 'projects.read', write: 'settings.global.update' },
  });
}
