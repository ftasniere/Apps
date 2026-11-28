import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeKpis } from '../../../src/modules/projects/project-kpis.js';
import { makeProject, money, TODAY } from '../../helpers/project-fixtures.js';

const B = (planned, committed, spent, currency = 'EUR') => ({
  planned: money(planned, currency),
  committed: money(committed, currency),
  spent: money(spent, currency),
});

const projects = [
  makeProject(1, { status: 'in_progress', progress: 40, plannedEnd: '2026-06-30', budget: B(1_000_000, 600_000, 300_000) }),
  makeProject(2, { status: 'at_risk', progress: 20, plannedEnd: '2026-02-01', budget: B(500_000, 650_000, 200_000) }),
  makeProject(3, {
    status: 'in_progress',
    health: 'red',
    progress: 60,
    plannedEnd: '2026-12-31',
    budget: B(2_000_000, 1_000_000, 500_000),
  }),
  makeProject(4, { status: 'closed', progress: 100, plannedEnd: '2026-01-15', budget: B(300_000, 300_000, 280_000) }),
  makeProject(5, { status: 'archived', progress: 100, budget: B(100_000, 100_000, 100_000) }),
  makeProject(6, { status: 'paused', progress: 0, plannedEnd: '2026-03-01', budget: B(400_000, 0, 0) }),
  makeProject(7, { status: 'in_progress', deletedAt: '2026-02-01T00:00:00Z', progress: 99 }),
];

test('nombre de projets : hors supprimés, archivés comptés à part', () => {
  const k = computeKpis({ projects, today: TODAY });
  assert.equal(k.total, 5);
  assert.equal(k.archived, 1);
});

test('projets par statut : un compteur pour chacun des dix statuts', () => {
  const { byStatus } = computeKpis({ projects, today: TODAY });
  assert.equal(Object.keys(byStatus).length, 10);
  assert.deepEqual(
    [byStatus.in_progress, byStatus.at_risk, byStatus.closed, byStatus.archived, byStatus.paused, byStatus.idea],
    [2, 1, 1, 1, 1, 0],
  );
});

test('projets en retard : échéance dépassée et projet non clos', () => {
  assert.equal(computeKpis({ projects, today: TODAY }).late, 2); // #2 (01/02) et #6 (01/03) ; #4 est clos
});

test('projets à risque : statut « en risque » ou santé rouge', () => {
  assert.equal(computeKpis({ projects, today: TODAY }).atRisk, 2); // #2 et #3
});

test('budgets engagé, consommé et écart (prévu − engagé), par devise, hors archivés et supprimés', () => {
  const { budget } = computeKpis({ projects, today: TODAY });
  assert.deepEqual(budget.EUR, { planned: 4_200_000, committed: 2_550_000, spent: 1_280_000, variance: 1_650_000 });
});

test('les devises ne sont jamais mélangées', () => {
  const mixed = [makeProject(1, { budget: B(1000, 500, 100) }), makeProject(2, { budget: B(2000, 2500, 100, 'USD') })];
  const { budget } = computeKpis({ projects: mixed, today: TODAY });
  assert.deepEqual(Object.keys(budget).sort(), ['EUR', 'USD']);
  assert.equal(budget.USD.variance, -500, 'dépassement négatif');
});

test('avancement moyen : projets non clos, null s’il n’y en a pas', () => {
  assert.equal(computeKpis({ projects, today: TODAY }).averageProgress, 30); // (40+20+60+0)/4
  assert.equal(computeKpis({ projects: [makeProject(1, { status: 'closed' })], today: TODAY }).averageProgress, null);
});

test('risques critiques et décisions en attente (0 tant que ces fichiers sont vides)', () => {
  assert.deepEqual(
    [computeKpis({ projects, today: TODAY }).criticalRisks, computeKpis({ projects, today: TODAY }).pendingDecisions],
    [0, 0],
  );
  const risks = [
    { id: 'r1', projectId: projects[0].id, criticality: 20, status: 'open' },
    { id: 'r2', projectId: projects[0].id, criticality: 10, status: 'open' },
    { id: 'r3', projectId: projects[0].id, criticality: 25, status: 'closed' },
    { id: 'r4', projectId: projects[1].id, criticality: 15, status: 'open' },
    { id: 'r5', projectId: projects[1].id, criticality: 25, status: 'open', deletedAt: 'd' },
    { id: 'r6', projectId: 'prj_inconnu', criticality: 25, status: 'open' },
  ];
  const decisions = [
    { id: 'd1', projectId: projects[0].id, status: 'pending' },
    { id: 'd2', projectId: projects[0].id, status: 'decided' },
    { id: 'd3', projectId: projects[1].id, status: 'pending', deletedAt: 'd' },
  ];
  const k = computeKpis({ projects, risks, decisions, today: TODAY, riskThreshold: 15 });
  assert.equal(k.criticalRisks, 2);
  assert.equal(k.pendingDecisions, 1);
});

test('aucun projet : indicateurs à zéro, sans erreur', () => {
  const k = computeKpis({ projects: [], today: TODAY });
  assert.deepEqual([k.total, k.late, k.atRisk, k.averageProgress, k.budget], [0, 0, 0, null, {}]);
});
