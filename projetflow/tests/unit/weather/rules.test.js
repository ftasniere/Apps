import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGlobalStatus,
  compareWeather,
  trendOf,
  DIMENSIONS,
  STATUSES,
  DEFAULT_GLOBAL_RULE,
} from '../../../src/modules/weather/weather-model.js';
import { DEFAULT_THRESHOLDS, evaluateDimension, resolveSettings, validateSettings } from '../../../src/modules/weather/weather-rules.js';
import { computeIndicators, attentionPoints } from '../../../src/modules/weather/weather-kpis.js';

const dims = (...statuses) => statuses.map((status, i) => ({ code: DIMENSIONS[i].code, status }));

test('statut global par défaut : un rouge ⇒ rouge ; un orange sans rouge ⇒ orange ; sinon vert', () => {
  assert.equal(computeGlobalStatus(dims('green', 'green', 'green')).status, 'green');
  assert.equal(computeGlobalStatus(dims('green', 'amber', 'green')).status, 'amber');
  assert.equal(computeGlobalStatus(dims('amber', 'amber', 'amber')).status, 'amber');
  assert.equal(computeGlobalStatus(dims('green', 'red', 'green')).status, 'red');
  assert.equal(computeGlobalStatus(dims('amber', 'red', 'amber')).status, 'red');
  assert.equal(computeGlobalStatus([]).status, 'green', 'aucune dimension : vert');
  assert.match(computeGlobalStatus(dims('red', 'red')).reason, /2 dimension\(s\) rouge/);
});

test('statut global paramétrable : seuil d’oranges, rouge toléré, orange désactivé', () => {
  const rule = { ...DEFAULT_GLOBAL_RULE, redIfAmberAtLeast: 3 };
  assert.equal(computeGlobalStatus(dims('amber', 'amber'), rule).status, 'amber');
  assert.equal(computeGlobalStatus(dims('amber', 'amber', 'amber'), rule).status, 'red');
  assert.equal(
    computeGlobalStatus(dims('red', 'green'), { ...DEFAULT_GLOBAL_RULE, redIfAnyRed: false }).status,
    'amber',
    'rouge non déclencheur : au plus orange',
  );
  assert.equal(computeGlobalStatus(dims('amber', 'green'), { ...DEFAULT_GLOBAL_RULE, amberIfAnyAmber: false }).status, 'green');
  assert.equal(
    computeGlobalStatus(dims('amber', 'amber'), { ...DEFAULT_GLOBAL_RULE, amberIfAnyAmber: false, amberIfAmberAtLeast: 2 }).status,
    'amber',
  );
  assert.equal(STATUSES.length, 3);
  assert.equal(
    new Set(STATUSES.map((s) => s.symbol)).size,
    3,
    'trois formes distinctes : l’information ne repose pas sur la couleur seule',
  );
});

test('tendance : une baisse de gravité est une amélioration', () => {
  assert.equal(trendOf('red', 'amber'), 'improving');
  assert.equal(trendOf('green', 'amber'), 'degrading');
  assert.equal(trendOf('amber', 'amber'), 'stable');
  assert.equal(trendOf(null, 'red'), 'stable', 'sans période précédente : stable');
});

const base = () => ({
  project: {
    plannedStart: '2026-01-01',
    plannedEnd: '2026-12-31',
    progress: 50,
    budget: { planned: { amountMinor: 1_000_000 }, committed: { amountMinor: 600_000 }, spent: { amountMinor: 400_000 } },
  },
  tasks: [],
  milestones: [],
  risks: [],
  decisions: [],
  meetingActions: [],
  communication: { late: 0, awaitingValidation: 0, coverage: 100 },
  stakeholders: [],
});
const ind = (data, today = '2026-07-02') => computeIndicators(data, { today });

test('indicateurs : avancement attendu, budget en pourcentages entiers, retards, jalons à venir', () => {
  const data = base();
  data.tasks = [
    { kind: 'task', end: '2026-06-01', progress: 40, assigneeId: 'res_a', durationDays: 30 },
    { kind: 'task', end: '2026-06-01', progress: 100 },
    { kind: 'task', end: '2026-09-01', progress: 0 },
    { kind: 'phase', end: '2026-01-01', progress: 0 },
    { kind: 'task', end: '2026-01-01', progress: 0, deletedAt: '2026-01-02T00:00:00Z' },
  ];
  data.milestones = [
    { id: 'm1', name: 'Passé', date: '2026-05-01' },
    { id: 'm2', name: 'Atteint', date: '2026-05-01', status: 'done' },
    { id: 'm3', name: 'Futur B', date: '2026-10-01' },
    { id: 'm4', name: 'Futur A', date: '2026-08-01' },
  ];
  const i = ind(data);
  assert.deepEqual(i.progress, { value: 50, expected: 50, gap: 0 });
  assert.deepEqual([i.budget.spentPercent, i.budget.committedPercent], [40, 60]);
  assert.deepEqual(
    [i.schedule.lateTasks, i.schedule.lateMilestones],
    [1, 1],
    'phases, tâches terminées, supprimées et jalons atteints exclus',
  );
  assert.deepEqual(
    i.schedule.upcomingMilestones.map((m) => m.name),
    ['Futur A', 'Futur B'],
    'triés par date',
  );
  assert.equal(i.schedule.daysToEnd, 182);
  assert.equal(i.schedule.daysOverdue, 0);
  assert.equal(ind(base(), '2027-02-01').schedule.daysOverdue, 32);
  assert.equal(
    ind({ ...base(), project: { ...base().project, progress: 100 } }, '2027-02-01').schedule.daysOverdue,
    0,
    'terminé : pas de retard de fin',
  );
});

test('indicateurs : risques critiques, actions en retard, décisions en attente, parties prenantes, surcharge', () => {
  const data = base();
  data.risks = [
    {
      id: 'r1',
      title: 'Critique',
      criticality: 20,
      status: 'open',
      actions: [
        { title: 'A', dueDate: '2026-06-01', status: 'todo' },
        { title: 'B', dueDate: '2026-06-01', status: 'done' },
      ],
    },
    { id: 'r2', title: 'Élevé', criticality: 12, status: 'in_progress' },
    { id: 'r3', title: 'Clos', criticality: 25, status: 'closed' },
    { id: 'r4', title: 'Opportunité', kind: 'opportunity', criticality: 25, status: 'open' },
  ];
  data.meetingActions = [
    { title: 'Réunion', dueDate: '2026-06-15', status: 'open' },
    { title: 'Faite', dueDate: '2026-06-15', status: 'done' },
  ];
  data.decisions = [
    { status: 'pending', createdAt: '2026-06-20T00:00:00Z' },
    { status: 'approved', createdAt: '2026-01-01T00:00:00Z' },
    { status: 'pending', createdAt: '2026-05-01T00:00:00Z' },
  ];
  data.stakeholders = [
    { influence: 5, interest: 4, supportLevel: 'opponent' },
    { influence: 5, interest: 5, supportLevel: 'supporter' },
    { influence: 1, interest: 1, supportLevel: 'opponent' },
    { influence: 5, interest: 5, supportLevel: 'reluctant', deletedAt: 'x' },
  ];
  data.tasks = [
    { kind: 'task', end: '2026-09-01', progress: 0, assigneeId: 'res_a', durationDays: 30 },
    { kind: 'task', end: '2026-09-01', progress: 50, assigneeId: 'res_b', durationDays: 30 },
  ];
  const i = ind(data);
  assert.deepEqual([i.risks.open, i.risks.critical, i.risks.high, i.risks.overdueActions], [2, 1, 1, 1]);
  assert.deepEqual(
    i.risks.top.map((r) => r.id),
    ['r1', 'r2'],
  );
  assert.deepEqual(i.actions, { overdue: 2, overdueRiskActions: 1, overdueMeetingActions: 1 });
  assert.deepEqual([i.decisions.pending, i.decisions.oldestDays], [2, 62]);
  assert.deepEqual([i.stakeholders.total, i.stakeholders.atRisk], [2, 1], 'seules les parties prenantes clés actives comptent');
  assert.deepEqual(
    [i.resources.overloaded, i.resources.maxLoadDays],
    [1, 30],
    '30 j restants > 20 j de capacité ; 15 j restants : pas de surcharge',
  );
});

test('indicateurs : données absentes ou invalides ⇒ valeurs neutres, jamais d’erreur ni de NaN', () => {
  const i = ind({ project: {}, communication: undefined });
  assert.deepEqual([i.progress.value, i.progress.expected, i.budget.spentPercent, i.budget.planned], [0, 0, null, null]);
  assert.equal(i.communication.coverage, null);
  assert.equal(JSON.stringify(i).includes('NaN'), false);
  const zero = ind({ project: { budget: { planned: { amountMinor: 0 }, spent: { amountMinor: 100 } } } });
  assert.equal(zero.budget.spentPercent, null, 'budget prévu nul : pas de pourcentage');
});

test('statut par dimension : seuils orange et rouge, raisons explicites, périmètre et qualité saisis à la main', () => {
  const calm = ind(base());
  for (const d of DIMENSIONS.filter((x) => x.computed)) assert.equal(evaluateDimension(d.code, calm).status, 'green', d.code);
  assert.equal(evaluateDimension('scope', calm), null);
  assert.equal(evaluateDimension('quality', calm), null);
  const late = (n) => ({ ...calm, schedule: { ...calm.schedule, lateTasks: n } });
  assert.equal(evaluateDimension('planning', late(1)).status, 'amber');
  assert.equal(evaluateDimension('planning', late(4)).status, 'amber');
  assert.equal(evaluateDimension('planning', late(5)).status, 'red');
  assert.match(evaluateDimension('planning', late(5)).reasons[0], /5 tâche\(s\) ou jalon\(s\) en retard \(seuil rouge 5\)/);
  assert.equal(evaluateDimension('planning', { ...calm, progress: { value: 30, expected: 45, gap: 15 } }).status, 'amber');
  assert.equal(evaluateDimension('planning', { ...calm, progress: { value: 20, expected: 45, gap: 25 } }).status, 'red');
  const spent = (p) => ({ ...calm, budget: { ...calm.budget, spentPercent: p } });
  assert.deepEqual(
    [89, 90, 99, 100, 140].map((p) => evaluateDimension('budget', spent(p)).status),
    ['green', 'amber', 'amber', 'red', 'red'],
  );
  assert.equal(evaluateDimension('budget', spent(null)).status, 'green', 'budget non renseigné : non évaluable, vert');
  assert.equal(evaluateDimension('risks', { ...calm, risks: { ...calm.risks, critical: 1 } }).status, 'red');
  assert.equal(evaluateDimension('risks', { ...calm, risks: { ...calm.risks, high: 2 } }).status, 'amber');
  assert.equal(
    evaluateDimension('decisions', { ...calm, decisions: { pending: 1, oldestDays: 3 } }).status,
    'green',
    'récente : pas encore un retard',
  );
  assert.equal(evaluateDimension('decisions', { ...calm, decisions: { pending: 1, oldestDays: 10 } }).status, 'amber');
  assert.equal(evaluateDimension('decisions', { ...calm, decisions: { pending: 1, oldestDays: 31 } }).status, 'red');
  assert.equal(evaluateDimension('communication', { ...calm, communication: { late: 0, coverage: 70 } }).status, 'amber');
  assert.equal(evaluateDimension('communication', { ...calm, communication: { late: 0, coverage: 40 } }).status, 'red');
  assert.equal(evaluateDimension('communication', { ...calm, communication: { late: 0, coverage: null } }).status, 'green');
  assert.equal(evaluateDimension('stakeholders', { ...calm, stakeholders: { total: 4, atRisk: 1 } }).status, 'amber');
  assert.equal(evaluateDimension('resources', { ...calm, resources: { ...calm.resources, overloaded: 3 } }).status, 'red');
  const custom = { ...DEFAULT_THRESHOLDS, budget: { ...DEFAULT_THRESHOLDS.budget, amberSpentPercent: 50, redSpentPercent: 60 } };
  assert.equal(evaluateDimension('budget', spent(55), custom).status, 'amber', 'seuil réglé par l’Administrateur');
});

test('réglages : valeurs par défaut complétées, validation des seuils et de leur cohérence', () => {
  const s = resolveSettings(undefined);
  assert.deepEqual(validateSettings(s), {});
  assert.equal(
    resolveSettings({ thresholds: { budget: { amberSpentPercent: 80 } } }).thresholds.budget.redSpentPercent,
    100,
    'complété par le défaut',
  );
  const bad = resolveSettings({
    globalRule: { redIfAmberAtLeast: 0 },
    thresholds: { budget: { amberSpentPercent: 95, redSpentPercent: 90 }, communication: { amberCoverage: 50, redCoverage: 80 } },
  });
  const errors = validateSettings(bad);
  assert.ok(errors['globalRule.redIfAmberAtLeast']);
  assert.match(errors['thresholds.budget.redSpentPercent'], /plus sévère/);
  assert.match(errors['thresholds.communication.redCoverage'], /plus sévère/, 'couverture : plus bas = plus grave');
  assert.ok(
    validateSettings({ ...s, thresholds: { ...s.thresholds, risks: { ...s.thresholds.risks, criticalCriticality: -1 } } })[
      'thresholds.risks.criticalCriticality'
    ],
  );
  assert.ok(validateSettings({ ...s, globalRule: { ...s.globalRule, redIfAnyRed: 'oui' } })['globalRule.redIfAnyRed']);
});

test('comparaison avec la période précédente : globale, par dimension et par indicateur', () => {
  const current = {
    globalStatus: 'amber',
    dimensions: [
      { code: 'planning', status: 'amber' },
      { code: 'budget', status: 'green' },
    ],
    indicators: {
      progress: { value: 60 },
      budget: { spentPercent: 50 },
      schedule: { lateTasks: 2 },
      risks: { critical: 0 },
      decisions: { pending: 1 },
      actions: { overdue: 0 },
    },
  };
  const previous = {
    globalStatus: 'red',
    dimensions: [
      { code: 'planning', status: 'red' },
      { code: 'budget', status: 'green' },
    ],
    indicators: {
      progress: { value: 50 },
      budget: { spentPercent: 40 },
      schedule: { lateTasks: 5 },
      risks: { critical: 1 },
      decisions: { pending: 1 },
      actions: { overdue: 3 },
    },
  };
  const result = compareWeather(current, previous);
  assert.equal(result.global.trend, 'improving');
  assert.deepEqual(
    result.dimensions.map((d) => [d.code, d.trend, d.changed]),
    [
      ['planning', 'improving', true],
      ['budget', 'stable', false],
    ],
  );
  const by = Object.fromEntries(result.indicators.map((x) => [x.code, x.delta]));
  assert.deepEqual(by, { progress: 10, spent: 10, lateTasks: -3, criticalRisks: -1, pendingDecisions: 0, overdueActions: -3 });
  assert.deepEqual(compareWeather(current, null), {
    hasPrevious: false,
    global: { trend: 'stable', from: null, to: 'amber' },
    dimensions: [],
    indicators: [],
  });
  assert.equal(
    compareWeather(current, { ...previous, indicators: {} }).indicators[0].delta,
    null,
    'valeur précédente absente : pas de delta',
  );
});

test('points d’attention : rouge avant orange, justification prioritaire sur le calcul, vert exclu', () => {
  const points = attentionPoints([
    { code: 'planning', status: 'amber', justification: 'Retard du lot 2', reasons: ['3 tâches en retard'] },
    { code: 'budget', status: 'green' },
    { code: 'risks', status: 'red', justification: '', reasons: ['1 risque critique'] },
  ]);
  assert.deepEqual(
    points.map((p) => [p.code, p.text]),
    [
      ['risks', '1 risque critique'],
      ['planning', 'Retard du lot 2'],
    ],
  );
});
