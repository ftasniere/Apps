/**
 * Indicateurs du tableau de bord (fonctions pures).
 * Définitions : voir docs/projects.md. Les budgets excluent les projets archivés et supprimés ;
 * l'écart budgétaire est « prévu − engagé » (négatif = dépassement) ; les devises ne sont jamais mélangées.
 */
import { STATUSES, isClosed } from './project-model.js';
import { isAtRisk, isLate } from './project-filters.js';

/** Seuil de criticité (probabilité × impact) à partir duquel un risque est « critique ». */
export const DEFAULT_RISK_THRESHOLD = 15;

export function computeKpis({ projects, risks = [], decisions = [], today, riskThreshold = DEFAULT_RISK_THRESHOLD }) {
  const live = projects.filter((p) => !p.deletedAt);
  const active = live.filter((p) => p.status !== 'archived');
  const open = active.filter((p) => !isClosed(p.status));

  const byStatus = Object.fromEntries(STATUSES.map((s) => [s.code, live.filter((p) => p.status === s.code).length]));

  const budget = {};
  for (const p of active) {
    const currency = p.budget?.planned?.currency ?? p.budget?.committed?.currency ?? p.budget?.spent?.currency;
    if (!currency) continue;
    const row = (budget[currency] ??= { planned: 0, committed: 0, spent: 0, variance: 0 });
    row.planned += p.budget.planned?.amountMinor ?? 0;
    row.committed += p.budget.committed?.amountMinor ?? 0;
    row.spent += p.budget.spent?.amountMinor ?? 0;
    row.variance = row.planned - row.committed;
  }

  const ids = new Set(live.map((p) => p.id));
  return {
    total: active.length,
    archived: live.length - active.length,
    byStatus,
    late: open.filter((p) => isLate(p, today)).length,
    atRisk: open.filter(isAtRisk).length,
    budget,
    averageProgress: open.length ? Math.round(open.reduce((sum, p) => sum + (p.progress ?? 0), 0) / open.length) : null,
    criticalRisks: risks.filter((r) => !r.deletedAt && ids.has(r.projectId) && r.status !== 'closed' && r.criticality >= riskThreshold)
      .length,
    pendingDecisions: decisions.filter((d) => !d.deletedAt && ids.has(d.projectId) && d.status === 'pending').length,
  };
}
