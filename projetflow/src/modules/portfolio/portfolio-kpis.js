/**
 * Indicateurs consolidés d'un périmètre de projets (fonctions PURES, une passe sur chaque collection).
 * Les agrégats sont toujours recalculés à partir des projets : aucune donnée n'est dupliquée.
 * Définitions : docs/portfolio.md. Les devises ne sont jamais mélangées ; archivés et supprimés sont exclus des totaux.
 */
import { STATUSES, isClosed } from '../projects/project-model.js';
import { isAtRisk, isLate } from '../projects/project-filters.js';

export const DEFAULT_CAPACITY_DAYS = 20;
const DAY = 86_400_000;
const isoDay = (iso) => Date.parse(`${iso}T00:00:00Z`);
const currencyOf = (p) => p.budget?.planned?.currency ?? p.budget?.committed?.currency ?? p.budget?.spent?.currency;

/** Poids d'un projet dans la moyenne : budget prévu (une seule devise), sinon durée prévue, sinon poids égaux. */
function progressWeights(open) {
  if (!open.length) return { basis: null, weights: [] };
  const currencies = new Set(open.map(currencyOf));
  if (currencies.size === 1 && open.every((p) => Number.isInteger(p.budget?.planned?.amountMinor) && p.budget.planned.amountMinor > 0))
    return { basis: 'budget', weights: open.map((p) => p.budget.planned.amountMinor) };
  if (open.every((p) => p.plannedStart && p.plannedEnd && p.plannedEnd >= p.plannedStart))
    return { basis: 'duration', weights: open.map((p) => (isoDay(p.plannedEnd) - isoDay(p.plannedStart)) / DAY + 1) };
  return { basis: 'equal', weights: open.map(() => 1) };
}

export function computePortfolioKpis({
  projects,
  tasks = [],
  milestones = [],
  risks = [],
  decisions = [],
  entries = [],
  objectives = [],
  doneStatuses = new Set(),
  today,
  riskThreshold = 15,
  capacityDays = DEFAULT_CAPACITY_DAYS,
}) {
  const live = projects.filter((p) => !p.deletedAt);
  const active = live.filter((p) => p.status !== 'archived');
  const open = active.filter((p) => !isClosed(p.status));
  const inScope = new Set(live.map((p) => p.id));
  const openIds = new Set(open.map((p) => p.id));

  const byStatus = Object.fromEntries(STATUSES.map((s) => [s.code, 0]));
  for (const p of live) byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;

  const budget = {};
  for (const p of active) {
    const currency = currencyOf(p);
    if (!currency) continue;
    const row = (budget[currency] ??= { planned: 0, committed: 0, spent: 0, remaining: 0, variance: 0 });
    row.planned += p.budget.planned?.amountMinor ?? 0;
    row.committed += p.budget.committed?.amountMinor ?? 0;
    row.spent += p.budget.spent?.amountMinor ?? 0;
  }
  for (const row of Object.values(budget)) {
    row.remaining = row.planned - row.spent;
    row.variance = row.planned - row.committed;
  }

  const { basis, weights } = progressWeights(open);
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const progress = {
    basis,
    weighted: open.length && totalWeight ? Math.round(open.reduce((s, p, i) => s + (p.progress ?? 0) * weights[i], 0) / totalWeight) : null,
    simple: open.length ? Math.round(open.reduce((s, p) => s + (p.progress ?? 0), 0) / open.length) : null,
  };

  let criticalRisks = 0;
  for (const r of risks)
    if (!r.deletedAt && inScope.has(r.projectId) && r.status !== 'closed' && r.criticality >= riskThreshold) criticalRisks += 1;
  let pendingDecisions = 0;
  for (const d of decisions) if (!d.deletedAt && inScope.has(d.projectId) && d.status === 'pending') pendingDecisions += 1;

  let total = 0;
  let due = 0;
  let reached = 0;
  for (const m of milestones) {
    if (m.deletedAt || !inScope.has(m.projectId)) continue;
    total += 1;
    const done = doneStatuses.has(m.status);
    if (done || (m.date && m.date <= today)) due += 1;
    if (done) reached += 1;
  }

  const load = new Map();
  for (const t of tasks) {
    if (t.deletedAt || t.kind === 'phase' || !t.assigneeId || !openIds.has(t.projectId) || doneStatuses.has(t.status)) continue;
    const row = load.get(t.assigneeId) ?? { resourceId: t.assigneeId, days: 0, projectIds: new Set() };
    row.days += (t.durationDays ?? 0) * (1 - (t.progress ?? 0) / 100);
    row.projectIds.add(t.projectId);
    load.set(t.assigneeId, row);
  }
  const workload = [...load.values()]
    .map((r) => ({
      resourceId: r.resourceId,
      days: Math.round(r.days * 10) / 10,
      projects: r.projectIds.size,
      capacity: capacityDays,
      load: Math.round((r.days / capacityDays) * 100) / 100,
    }))
    .map((r) => ({ ...r, overloaded: r.load > 1 }))
    .sort((a, b) => b.days - a.days || a.resourceId.localeCompare(b.resourceId));

  const weightOf = new Map(objectives.filter((o) => o.active !== false).map((o) => [o.id, o.weight ?? 0]));
  let strategicValue = 0;
  for (const e of entries) {
    if (!openIds.has(e.projectId)) continue;
    for (const id of e.objectiveIds ?? []) strategicValue += weightOf.get(id) ?? 0;
  }

  return {
    total: active.length,
    archived: live.length - active.length,
    byStatus,
    budget,
    progress,
    late: open.filter((p) => isLate(p, today)).length,
    atRisk: open.filter(isAtRisk).length,
    criticalRisks,
    pendingDecisions,
    milestones: { due, reached, total, rate: due ? Math.round((reached / due) * 100) : null },
    workload,
    strategicValue,
  };
}
