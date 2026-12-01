/** Dépôt des ressources/personnes (resources.json) : sponsor, chef de projet, membres d'équipe. */
import { createRepository } from './base-repository.js';

export function createResourceRepository({ engine, assertCan, actorId, now }) {
  return createRepository({
    domain: 'resources',
    collection: 'resources',
    prefix: 'res',
    engine,
    assertCan,
    actorId,
    now,
    permissions: { read: 'projects.read', write: 'resources.manage' },
  });
}
