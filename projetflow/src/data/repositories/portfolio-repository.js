/**
 * portfolio.json : portefeuilles, programmes, initiatives, référentiels, rattachements de projets, scoring.
 * Écriture : `portfolio.manage` par défaut (les référentiels exigent `settings.global.update`, précisé à chaque transaction).
 */
import { PORTFOLIO_COLLECTIONS } from '../files.js';
import { createDomainRepository } from './domain-repository.js';

export const createPortfolioRepository = (shared) =>
  createDomainRepository({ ...shared, domain: 'portfolio', collections: [...PORTFOLIO_COLLECTIONS], writePermission: 'portfolio.manage' });
