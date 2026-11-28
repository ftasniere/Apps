/** Vues enregistrées et situations figées (portfolio.json › savedViews, snapshots) : même fichier que le portefeuille, collections dédiées. */
import { createDomainRepository } from './domain-repository.js';

export const createReportRepository = (shared) =>
  createDomainRepository({ ...shared, domain: 'portfolio', collections: ['savedViews', 'snapshots'], writePermission: 'portfolio.manage' });
