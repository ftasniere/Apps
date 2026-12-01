import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, REPORT_TYPES, compareSnapshots, snapshotOf } from '../../../src/modules/reports/report-service.js';
import { buildRows } from '../../../src/modules/portfolio/portfolio-filters.js';
import { computePortfolioKpis } from '../../../src/modules/portfolio/portfolio-kpis.js';
import { DEFAULT_GOVERNANCE } from '../../../src/modules/governance/risk-matrix.js';
import { TODAY, DONE, money, project, task, milestone, risk, decision, entry } from '../../helpers/portfolio-fixtures.js';

const scope = () => {
  const projects = [
    project('a', {
      name: 'Refonte',
      progress: 80,
      plannedEnd: '2026-03-01',
      budget: { planned: money(100_000), committed: money(90_000), spent: money(95_000) },
    }),
    project('b', { name: 'Migration', progress: 20, status: 'at_risk' }),
  ];
  const data = {
    projects,
    entries: [entry('a', { directionId: 'dir_1' })],
    portfolios: [{ id: 'pfl_1', name: 'Transformation' }],
    programs: [],
    directions: [{ id: 'dir_1', name: 'DSI' }],
    objectives: [],
    risks: [
      risk('r1', 'a', { criticality: 20, title: 'Fournisseur unique', ownerId: 'res_1' }),
      risk('r2', 'b', { criticality: 6 }),
      risk('r3', 'b', { status: 'closed' }),
    ],
    decisions: [
      decision('d1', 'a', { subject: 'Choisir l’hébergeur', createdAt: '2026-02-20T00:00:00.000Z' }),
      decision('d2', 'b', { status: 'approved', outcome: 'Validé' }),
    ],
    tasks: [task('t1', 'a', { durationDays: 4 })],
    milestones: [milestone('m1', 'a', { status: 'done' }), milestone('m2', 'a')],
    matrix: DEFAULT_GOVERNANCE,
    resourceNames: new Map([['res_1', 'Alex Exemple']]),
  };
  const rows = buildRows(data);
  const kpis = computePortfolioKpis({ ...data, today: TODAY, doneStatuses: DONE, riskThreshold: 15 });
  return { ...data, rows, kpis, today: TODAY, filters: { portfolioId: 'pfl_1' }, scopeLabel: 'Transformation' };
};

test('quatre types de rapports', () => {
  assert.deepEqual(
    REPORT_TYPES.map((t) => t.code),
    ['progress', 'risks', 'budget', 'decisions'],
  );
});

test('génération d’un rapport : structure commune (titre, date, périmètre, indicateurs, tableaux, graphiques)', () => {
  for (const { code } of REPORT_TYPES) {
    const report = buildReport(code, scope(), { generatedAt: '2026-03-09T10:00:00.000Z' });
    assert.equal(report.type, code);
    assert.equal(report.generatedAt, '2026-03-09T10:00:00.000Z');
    assert.deepEqual(report.filters, { portfolioId: 'pfl_1' });
    assert.equal(report.scopeLabel, 'Transformation');
    assert.ok(report.title && report.kpis.length && report.tables.length, code);
    for (const t of report.tables) for (const row of t.rows) for (const c of t.columns) assert.ok(c.key in row, `${code}/${t.id}/${c.key}`);
    for (const chart of report.charts ?? []) assert.ok(chart.title && chart.description && chart.series.length, `${code}/${chart.id}`);
  }
});

test('rapport d’avancement : un ligne par projet, retards signalés, avancement pondéré', () => {
  const r = buildReport('progress', scope(), { generatedAt: 'x' });
  const table = r.tables[0];
  assert.deepEqual(
    table.rows.map((x) => [x.code, x.progress, x.late]),
    [
      ['A', 80, 'Oui'],
      ['B', 20, 'Non'],
    ],
  );
  assert.equal(r.kpis.find((k) => k.id === 'late').value, 1);
  assert.equal(r.kpis.find((k) => k.id === 'milestones').value, '50 %');
});

test('rapport de risques : risques ouverts classés par criticité, niveau, projet, responsable', () => {
  const r = buildReport('risks', scope(), { generatedAt: 'x' });
  const rows = r.tables[0].rows;
  assert.deepEqual(
    rows.map((x) => [x.title, x.criticality, x.level, x.project, x.owner]),
    [
      ['Fournisseur unique', 20, 'Critique', 'Refonte', 'Alex Exemple'],
      ['Risque r2', 6, 'Moyen', 'Migration', '—'],
    ],
  );
  assert.equal(r.kpis.find((k) => k.id === 'critical').value, 1);
});

test('rapport budgétaire : budget par projet et totaux par devise, écart signalé', () => {
  const r = buildReport('budget', scope(), { generatedAt: 'x' });
  const a = r.tables[0].rows.find((x) => x.code === 'A');
  assert.deepEqual([a.planned, a.committed, a.spent, a.remaining, a.variance], [100_000, 90_000, 95_000, 5_000, 10_000]);
  assert.ok(r.kpis.some((k) => k.id === 'planned-EUR'));
  assert.ok(r.charts.length >= 1);
});

test('rapport de décisions : en attente avec ancienneté, répartition par statut', () => {
  const r = buildReport('decisions', scope(), { generatedAt: 'x' });
  assert.deepEqual(
    r.tables[0].rows.map((x) => [x.subject, x.status, x.ageDays]),
    [
      ['Choisir l’hébergeur', 'En attente', 17],
      ['Décision d2', 'Approuvée', null],
    ],
  );
  assert.equal(r.kpis.find((k) => k.id === 'pending').value, 1);
});

test('un rapport ne contient que les projets du périmètre', () => {
  const s = scope();
  s.rows = s.rows.filter((row) => row.project.id === 'b');
  const r = buildReport('progress', s, { generatedAt: 'x' });
  assert.deepEqual(
    r.tables[0].rows.map((x) => x.code),
    ['B'],
  );
});

test('situation figée et comparaison entre deux périodes', () => {
  const before = snapshotOf(scope().kpis, { id: 's1', label: 'T1', at: '2026-01-31T00:00:00.000Z', projectCount: 2 });
  const afterScope = scope();
  afterScope.kpis = {
    ...afterScope.kpis,
    total: 5,
    late: 0,
    criticalRisks: 4,
    budget: { EUR: { planned: 400_000, committed: 300_000, spent: 120_000, remaining: 280_000, variance: 100_000 } },
    progress: { ...afterScope.kpis.progress, weighted: 60 },
  };
  const after = snapshotOf(afterScope.kpis, { id: 'now', label: 'Aujourd’hui', at: '2026-03-09T00:00:00.000Z', projectCount: 5 });
  const cmp = compareSnapshots(before, after);
  const row = (id) => cmp.rows.find((r) => r.id === id);
  assert.deepEqual([row('total').before, row('total').after, row('total').delta], [2, 5, 3]);
  assert.equal(row('late').delta, -1);
  assert.equal(row('criticalRisks').delta, 3);
  assert.equal(row('weightedProgress').delta, 60 - (before.kpis.progress.weighted ?? 0));
  assert.deepEqual([row('planned-EUR').before, row('planned-EUR').after], [before.kpis.budget.EUR.planned, 400_000]);
  assert.equal(row('total').trend, 'up');
  assert.equal(row('late').trend, 'down');
  assert.deepEqual([cmp.from.label, cmp.to.label], ['T1', 'Aujourd’hui']);
  assert.equal(
    compareSnapshots(before, before).rows.every((r) => r.delta === 0 && r.trend === 'flat'),
    true,
  );
});

test('comparaison : un indicateur absent d’un côté donne une variation vide', () => {
  const a = snapshotOf(
    { total: 1, byStatus: {}, budget: {}, progress: { weighted: null }, milestones: { rate: null } },
    { id: 'a', label: 'A', at: 'x', projectCount: 1 },
  );
  const b = snapshotOf(
    { total: 1, byStatus: {}, budget: {}, progress: { weighted: 40 }, milestones: { rate: 50 } },
    { id: 'b', label: 'B', at: 'y', projectCount: 1 },
  );
  const cmp = compareSnapshots(a, b);
  assert.deepEqual(
    [cmp.rows.find((r) => r.id === 'weightedProgress').delta, cmp.rows.find((r) => r.id === 'weightedProgress').after],
    [null, 40],
  );
});
