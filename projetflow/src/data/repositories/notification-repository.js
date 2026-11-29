/** Dépôt « notifications de communication » (comm-notifications.json : règles et historique). */
import { createDomainRepository } from './domain-repository.js';

export function createCommunicationNotificationRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'notifications',
    collections: ['notificationConfigs', 'notificationLog'],
    assertCan,
    readPermission: 'communication.read',
    writePermission: 'communication.update',
    actorId,
    now,
  });
}
