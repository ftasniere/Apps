/** Données de test fictives pour la gouvernance. Jour de référence : 2026-03-09 (lundi). */
export const TODAY = '2026-03-09';
export const PRJ = 'prj_TEST';

export const risk = (id, extra = {}) => ({
  id,
  projectId: PRJ,
  kind: 'risk',
  title: `Risque ${id}`,
  probability: 3,
  impact: 4,
  criticality: 12,
  strategy: 'mitigate',
  ownerId: 'res_1',
  status: 'open',
  actions: [],
  ...extra,
});

export const action = (id, extra = {}) => ({
  id,
  title: `Action ${id}`,
  ownerId: 'res_1',
  dueDate: '2026-03-20',
  status: 'todo',
  ...extra,
});

export const decision = (id, extra = {}) => ({
  id,
  projectId: PRJ,
  version: 1,
  rootId: id,
  subject: `Décision ${id}`,
  status: 'pending',
  createdAt: '2026-03-01T09:00:00.000Z',
  ...extra,
});

export const change = (id, extra = {}) => ({
  id,
  projectId: PRJ,
  title: `Demande ${id}`,
  status: 'submitted',
  requestedAt: '2026-03-01T09:00:00.000Z',
  ...extra,
});

export const FULL_EVALUATION = {
  scope: { level: 'low', description: 'Ajout d’un écran.' },
  schedule: { level: 'medium', description: 'Retard de 3 jours.', days: 3 },
  budget: { level: 'medium', description: 'Surcoût.', amountMinor: 500_000, currency: 'EUR' },
  risks: { level: 'none' },
  quality: { level: 'low', description: 'Tests complémentaires.' },
};
