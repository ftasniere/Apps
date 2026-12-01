import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePortfolioKpis } from '../../../src/modules/portfolio/portfolio-kpis.js';
import { TODAY, DONE, money, project, task, milestone, risk, decision, entry, objective } from '../../helpers/portfolio-fixtures.js';

const kpis = (input) => computePortfolioKpis({ today: TODAY, doneStatuses: DONE, riskThreshold: 15, ...input });

test('portefeuille vide : zéros et valeurs absentes, jamais d’erreur', () => {
  const k = kpis({ projects: [] });
  assert.deepEqual([k.total, k.late, k.atRisk, k.criticalRisks, k.pendingDecisions, k.strategicValue], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual([k.progress.weighted, k.milestones.rate, k.budget, k.workload], [null, null, {}, []]);
});

test('nombre de projets par statut ; archivés comptés à part, supprimés ignorés', () => {
  const k = kpis({
    projects: [
      project('a', { status: 'idea' }),
      project('b'),
      project('c'),
      project('d', { status: 'archived' }),
      project('e', { deletedAt: 'x' }),
    ],
  });
  assert.deepEqual([k.total, k.archived], [3, 1]);
  assert.deepEqual([k.byStatus.idea, k.byStatus.in_progress, k.byStatus.archived], [1, 2, 1]);
});

test('budget consolidé : total, engagé, consommé, restant et écart, par devise (jamais mélangées)', () => {
  const k = kpis({
    projects: [
      project('a', { budget: { planned: money(100_000), committed: money(80_000), spent: money(40_000) } }),
      project('b', { budget: { planned: money(50_000), committed: money(60_000), spent: money(55_000) } }),
      project('c', { budget: { planned: money(10_000, 'CHF'), committed: money(2_000, 'CHF'), spent: money(1_000, 'CHF') } }),
      project('d', { status: 'archived' }),
    ],
  });
  assert.deepEqual(k.budget.EUR, { planned: 150_000, committed: 140_000, spent: 95_000, remaining: 55_000, variance: 10_000 });
  assert.deepEqual(k.budget.CHF, { planned: 10_000, committed: 2_000, spent: 1_000, remaining: 9_000, variance: 8_000 });
  assert.deepEqual(Object.keys(k.budget).sort(), ['CHF', 'EUR']);
});

test('écart budgétaire négatif en cas de dépassement ; reste négatif si la consommation dépasse le prévu', () => {
  const k = kpis({ projects: [project('a', { budget: { planned: money(100), committed: money(150), spent: money(130) } })] });
  assert.deepEqual([k.budget.EUR.variance, k.budget.EUR.remaining], [-50, -30]);
});

test('avancement moyen pondéré par le budget prévu (projets non clos)', () => {
  const k = kpis({
    projects: [
      project('a', { progress: 100, budget: { planned: money(300_000) } }),
      project('b', { progress: 0, budget: { planned: money(100_000) } }),
      project('c', { status: 'closed', progress: 100 }),
    ],
  });
  assert.deepEqual([k.progress.weighted, k.progress.simple, k.progress.basis], [75, 50, 'budget']);
});

test('avancement pondéré : repli sur la durée prévue, puis poids égaux', () => {
  const byDuration = kpis({
    projects: [
      project('a', { progress: 100, budget: undefined, plannedStart: '2026-01-05', plannedEnd: '2026-01-15' }),
      project('b', { progress: 0, budget: undefined, plannedStart: '2026-01-05', plannedEnd: '2026-01-05' }),
    ],
  });
  assert.equal(byDuration.progress.basis, 'duration');
  assert.equal(byDuration.progress.weighted, 92, 'durée de 11 jours contre 1 jour');
  const equal = kpis({
    projects: [
      project('a', { progress: 100, budget: undefined, plannedStart: undefined }),
      project('b', { progress: 50, budget: undefined, plannedStart: undefined }),
    ],
  });
  assert.deepEqual([equal.progress.basis, equal.progress.weighted], ['equal', 75]);
});

test('avancement pondéré : devises différentes ⇒ pas de pondération par le budget', () => {
  const k = kpis({
    projects: [
      project('a', { progress: 100, budget: { planned: money(100) } }),
      project('b', { progress: 0, budget: { planned: money(100, 'CHF') } }),
    ],
  });
  assert.notEqual(k.progress.basis, 'budget');
});

test('projets en retard et à risque (mêmes règles que le tableau de bord des projets)', () => {
  const k = kpis({
    projects: [
      project('a', { plannedEnd: '2026-03-01' }),
      project('b', { plannedEnd: '2026-03-01', status: 'closed' }),
      project('c', { status: 'at_risk' }),
      project('d', { health: 'red' }),
      project('e'),
    ],
  });
  assert.deepEqual([k.late, k.atRisk], [1, 2]);
});

test('risques critiques consolidés : seuil, risques ouverts, projets du périmètre seulement', () => {
  const k = kpis({
    projects: [project('a'), project('b')],
    risks: [
      risk('r1', 'a', { criticality: 20 }),
      risk('r2', 'a', { criticality: 15 }),
      risk('r3', 'b', { criticality: 14 }),
      risk('r4', 'b', { criticality: 25, status: 'closed' }),
      risk('r5', 'zz', { criticality: 25 }),
      risk('r6', 'a', { criticality: 25, deletedAt: 'x' }),
    ],
  });
  assert.equal(k.criticalRisks, 2);
  assert.equal(
    kpis({ projects: [project('a')], risks: [risk('r1', 'a', { criticality: 10 })], riskThreshold: 10 }).criticalRisks,
    1,
    'seuil paramétrable',
  );
});

test('décisions en attente consolidées', () => {
  const k = kpis({
    projects: [project('a')],
    decisions: [decision('d1', 'a'), decision('d2', 'a', { status: 'approved' }), decision('d3', 'zz')],
  });
  assert.equal(k.pendingDecisions, 1);
});

test('taux de réalisation des jalons : atteints parmi ceux échus', () => {
  const k = kpis({
    projects: [project('a')],
    milestones: [
      milestone('m1', 'a', { date: '2026-02-01', status: 'done' }),
      milestone('m2', 'a', { date: '2026-02-15', status: 'todo' }),
      milestone('m3', 'a', { date: '2026-03-09', status: 'done' }),
      milestone('m4', 'a', { date: '2026-06-01', status: 'todo' }),
      milestone('m5', 'a', { date: '2026-06-01', status: 'done' }),
      milestone('m6', 'a', { date: '2026-01-01', status: 'done', deletedAt: 'x' }),
      milestone('m7', 'zz', { date: '2026-01-01', status: 'done' }),
    ],
  });
  assert.deepEqual(k.milestones, { due: 4, reached: 3, rate: 75, total: 5 });
});

test('charge des ressources : jours restants des tâches ouvertes, capacité, surcharge', () => {
  const k = kpis({
    projects: [project('a'), project('b'), project('c', { status: 'closed' })],
    capacityDays: 20,
    tasks: [
      task('t1', 'a', { durationDays: 10, progress: 50, assigneeId: 'res_1' }),
      task('t2', 'b', { durationDays: 20, assigneeId: 'res_1' }),
      task('t3', 'a', { durationDays: 5, assigneeId: 'res_2' }),
      task('t4', 'a', { durationDays: 9, assigneeId: 'res_2', status: 'done' }),
      task('t5', 'a', { kind: 'phase', durationDays: 99, assigneeId: 'res_2' }),
      task('t6', 'a', { durationDays: 7, deletedAt: 'x', assigneeId: 'res_2' }),
      task('t7', 'a', { durationDays: 3 }),
      { ...task('t8', 'a', { durationDays: 4 }), assigneeId: undefined },
      task('t9', 'c', { durationDays: 30, assigneeId: 'res_2' }),
    ],
  });
  const byId = Object.fromEntries(k.workload.map((w) => [w.resourceId, w]));
  assert.deepEqual([byId.res_1.days, byId.res_1.projects, byId.res_1.load, byId.res_1.overloaded], [28, 2, 1.4, true]);
  assert.deepEqual([byId.res_2.days, byId.res_2.overloaded], [5, false]);
  assert.deepEqual(
    k.workload.map((w) => w.resourceId),
    ['res_1', 'res_2'],
  );
});

test('valeur stratégique cumulée : poids des objectifs liés, projets ouverts du périmètre', () => {
  const k = kpis({
    projects: [project('a'), project('b'), project('c', { status: 'closed' }), project('d')],
    objectives: [objective('o1', 5), objective('o2', 3), objective('o3', 8, { active: false })],
    entries: [
      entry('a', { objectiveIds: ['o1', 'o2'] }),
      entry('b', { objectiveIds: ['o1'] }),
      entry('c', { objectiveIds: ['o1'] }),
      entry('d', { objectiveIds: ['o3', 'inconnu'] }),
    ],
  });
  assert.equal(k.strategicValue, 13, '5 + 3 + 5 ; clos, inactifs et inconnus exclus');
});

test('performance : 500 projets, 10 000 tâches, 2 000 risques en moins d’une seconde', () => {
  const projects = Array.from({ length: 500 }, (_, i) => project(`p${i}`, { progress: i % 100 }));
  const tasks = Array.from({ length: 10_000 }, (_, i) => task(`t${i}`, `p${i % 500}`, { assigneeId: `res_${i % 40}`, progress: i % 100 }));
  const risks = Array.from({ length: 2_000 }, (_, i) => risk(`r${i}`, `p${i % 500}`, { criticality: i % 25 }));
  const started = performance.now();
  const k = kpis({ projects, tasks, risks, milestones: [], decisions: [] });
  assert.ok(performance.now() - started < 1000, `trop lent : ${Math.round(performance.now() - started)} ms`);
  assert.equal(k.total, 500);
  assert.equal(k.workload.length, 40);
});
