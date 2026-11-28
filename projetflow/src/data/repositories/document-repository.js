/** Dépôt « documentation projet » (documents.json : documents, modèles, réglages). Toute écriture passe par le moteur de synchronisation. */
import { createDomainRepository } from './domain-repository.js';

export const DOCUMENT_COLLECTIONS = Object.freeze(['documents', 'templates', 'documentSettings']);

export function createDocumentRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'documents',
    collections: [...DOCUMENT_COLLECTIONS],
    assertCan,
    readPermission: 'documents.read',
    writePermission: 'documents.update',
    actorId,
    now,
  });
}
