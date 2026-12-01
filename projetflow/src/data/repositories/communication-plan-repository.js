/** Dépôt « plan de communication » (communication-plan.json). */
import { createDomainRepository } from './domain-repository.js';

export function createCommunicationPlanRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'communication-plan',
    collections: ['plans'],
    assertCan,
    readPermission: 'communication.read',
    writePermission: 'communication.update',
    actorId,
    now,
  });
}
