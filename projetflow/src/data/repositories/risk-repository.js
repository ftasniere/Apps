/** Registre des risques (risks.json › risks). Écriture : `risks.manage` ; lecture : `projects.read`. */
import { createDomainRepository } from './domain-repository.js';

export const createRiskRepository = (shared) =>
  createDomainRepository({ ...shared, domain: 'risks', collections: ['risks'], writePermission: 'risks.manage' });
