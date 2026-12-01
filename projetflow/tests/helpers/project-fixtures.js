/** Données de test fictives (aucune donnée réelle). */
export const TODAY = '2026-03-02';

export const money = (amountMinor, currency = 'EUR') => ({ amountMinor, currency });

export function projectInput(managerId, overrides = {}) {
  return {
    code: 'PRJ-2026-001',
    name: 'Refonte du portail interne',
    status: 'in_progress',
    phase: 'execution',
    priority: 'high',
    health: 'green',
    progress: 40,
    visibility: 'all',
    managerId,
    plannedStart: '2026-01-05',
    plannedEnd: '2026-09-30',
    budget: { planned: money(10_000_000), committed: money(6_000_000), spent: money(4_000_000) },
    objectives: ['Réduire les délais de traitement'],
    ...overrides,
  };
}

/** Projet complet déjà normalisé (pour les tests purs de filtres, indicateurs et export). */
export function makeProject(n, overrides = {}) {
  return {
    id: `prj_${String(n).padStart(26, '0')}`,
    code: `PRJ-2026-${String(n).padStart(3, '0')}`,
    name: `Projet ${n}`,
    description: '',
    status: 'in_progress',
    phase: 'execution',
    priority: 'medium',
    health: 'green',
    progress: 50,
    visibility: 'all',
    managerId: 'res_A',
    plannedStart: '2026-01-01',
    plannedEnd: '2026-12-31',
    budget: { planned: money(1_000_000), committed: money(600_000), spent: money(300_000) },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  };
}
