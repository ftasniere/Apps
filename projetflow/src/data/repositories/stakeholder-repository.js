/** Dépôt « parties prenantes » (stakeholders.json). */
import { createDomainRepository } from './domain-repository.js';

export function createStakeholderRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'stakeholders',
    collections: ['stakeholders'],
    assertCan,
    readPermission: 'communication.read',
    writePermission: 'communication.stakeholders',
    actorId,
    now,
  });
}
