/** Dépôt « communication » (communication.json : communications, modèles de message, réglages). Écritures via le moteur de synchronisation. */
import { createDomainRepository } from './domain-repository.js';

export const COMMUNICATION_COLLECTIONS = Object.freeze(['communications', 'messageTemplates', 'communicationSettings']);

export function createCommunicationRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'communication',
    collections: [...COMMUNICATION_COLLECTIONS],
    assertCan,
    readPermission: 'communication.read',
    writePermission: 'communication.update',
    actorId,
    now,
  });
}
