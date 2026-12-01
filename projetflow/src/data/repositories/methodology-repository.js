/** Dépôt « méthodologie » (methodology.json : fiches méthode et réglages). Écritures via le moteur de synchronisation. */
import { createDomainRepository } from './domain-repository.js';

export function createMethodologyRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'methodology',
    collections: ['cards', 'settings'],
    assertCan,
    readPermission: 'methodology.read',
    writePermission: 'methodology.update',
    actorId,
    now,
  });
}
