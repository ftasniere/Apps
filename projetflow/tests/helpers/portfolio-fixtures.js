/** Données fictives du portefeuille. Jour de référence : 2026-03-09 (lundi). */
export const TODAY = '2026-03-09';
export const money = (amountMinor, currency = 'EUR') => ({ amountMinor, currency });

export const project = (id, extra = {}) => ({
  id,
  code: id.toUpperCase(),
  name: `Projet ${id}`,
  status: 'in_progress',
  priority: 'medium',
  health: 'green',
  progress: 0,
  managerId: 'res_1',
  plannedStart: '2026-01-05',
  plannedEnd: '2026-12-18',
  budget: { planned: money(100_000), committed: money(80_000), spent: money(40_000) },
  ...extra,
});
export const task = (id, projectId, extra = {}) => ({
  id,
  projectId,
  kind: 'task',
  name: id,
  durationDays: 10,
  progress: 0,
  status: 'todo',
  assigneeId: 'res_1',
  ...extra,
});
export const milestone = (id, projectId, extra = {}) => ({ id, projectId, name: id, date: '2026-02-01', status: 'todo', ...extra });
export const risk = (id, projectId, extra = {}) => ({
  id,
  projectId,
  kind: 'risk',
  title: `Risque ${id}`,
  probability: 3,
  impact: 4,
  criticality: 12,
  status: 'open',
  ...extra,
});
export const decision = (id, projectId, extra = {}) => ({
  id,
  projectId,
  subject: `Décision ${id}`,
  status: 'pending',
  createdAt: '2026-03-01T09:00:00.000Z',
  ...extra,
});
export const entry = (projectId, extra = {}) => ({
  id: `ent_${projectId}`,
  projectId,
  portfolioId: 'pfl_1',
  objectiveIds: [],
  scores: {},
  ...extra,
});
export const objective = (id, weight = 5, extra = {}) => ({ id, label: `Objectif ${id}`, weight, active: true, ...extra });
export const DONE = new Set(['done']);
