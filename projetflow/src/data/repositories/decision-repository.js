/**
 * decisions.json : décisions, comités (meetings) et acquittements d'alertes. Une seule transaction peut toucher
 * plusieurs collections ; chaque appel précise le droit exigé (`decisions.manage`, `decisions.decide`, `alerts.acknowledge`).
 */
import { createDomainRepository } from './domain-repository.js';

export const createDecisionRepository = (shared) =>
  createDomainRepository({
    ...shared,
    domain: 'decisions',
    collections: ['decisions', 'changeRequests', 'meetings', 'alertAcks'],
    writePermission: 'decisions.manage',
  });
