import { PORTFOLIO_COLLECTIONS } from '../files.js';

/** Identifiant stable du portefeuille créé par la migration (le même sur tous les postes : fusion sans doublon). */
export const MIGRATED_PORTFOLIO_ID = 'pfl_MIGRATED0000000000000000';

/**
 * portfolio.json v1 → v2 : ajoute portefeuilles, initiatives, scoring, vues enregistrées et situations figées.
 * S'il existe déjà des programmes ou des rattachements (v1 : sans portefeuille), ils sont rattachés à un portefeuille
 * « Portefeuille principal » à identifiant fixe. Aucune donnée existante n'est retirée.
 */
export function migratePortfolioV1ToV2(envelope) {
  const next = structuredClone(envelope);
  for (const name of PORTFOLIO_COLLECTIONS) if (!Array.isArray(next[name])) next[name] = [];
  const orphans = next.programs.some((p) => !p.portfolioId) || next.portfolioEntries.some((e) => !e.portfolioId);
  if (orphans) {
    if (!next.portfolios.some((p) => p.id === MIGRATED_PORTFOLIO_ID))
      next.portfolios.push({ id: MIGRATED_PORTFOLIO_ID, name: 'Portefeuille principal', status: 'active' });
    next.programs = next.programs.map((p) => (p.portfolioId ? p : { ...p, portfolioId: MIGRATED_PORTFOLIO_ID }));
    next.portfolioEntries = next.portfolioEntries.map((e) => (e.portfolioId ? e : { ...e, portfolioId: MIGRATED_PORTFOLIO_ID }));
  }
  return next;
}
