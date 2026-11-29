/** Dépôt « réunions de projet » (meetings.json, distinct des comités de pilotage de la gouvernance). */
import { createDomainRepository } from './domain-repository.js';

export function createMeetingRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'meetings',
    collections: ['meetings'],
    assertCan,
    readPermission: 'communication.read',
    writePermission: 'communication.meetings',
    actorId,
    now,
  });
}
