import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEIGHTS,
  CRITERIA,
  validateWeights,
  riskScoreOf,
  budgetScores,
  scoreProject,
  rankProjects,
} from '../../../src/modules/portfolio/priorization-service.js';
import { DEFAULT_GOVERNANCE } from '../../../src/modules/governance/risk-matrix.js';
import { money, project, risk, entry } from '../../helpers/portfolio-fixtures.js';

test('cinq critères et poids par défaut totalisant 100', () => {
  assert.deepEqual(
    CRITERIA.map((c) => c.code),
    ['value', 'complexity', 'risk', 'budget', 'urgency'],
  );
  assert.equal(
    Object.values(DEFAULT_WEIGHTS).reduce((s, w) => s + w, 0),
    100,
  );
  assert.deepEqual(validateWeights(DEFAULT_WEIGHTS), {});
});

test('validation des poids : entiers de 0 à 100, total 100', () => {
  assert.ok(validateWeights({ ...DEFAULT_WEIGHTS, value: 60 }).total);
  assert.ok(validateWeights({ ...DEFAULT_WEIGHTS, value: -5, urgency: 45 }).value);
  assert.ok(validateWeights({ ...DEFAULT_WEIGHTS, value: 30.5, urgency: 19.5 }).value);
  assert.ok(validateWeights({ value: 100 }).complexity, 'tous les critères sont obligatoires');
  assert.deepEqual(validateWeights({ value: 100, complexity: 0, risk: 0, budget: 0, urgency: 0 }), {});
});

test('score de risque 1–5 dérivé de la criticité des risques ouverts du projet', () => {
  const m = DEFAULT_GOVERNANCE; // 5 × 5 → criticité maximale 25
  const score = (list) => riskScoreOf(list, m);
  assert.equal(score([]), 1, 'aucun risque');
  assert.equal(score([risk('r', 'a', { criticality: 4 })]), 1);
  assert.equal(score([risk('r', 'a', { criticality: 5 })]), 1);
  assert.equal(score([risk('r', 'a', { criticality: 6 })]), 2);
  assert.equal(score([risk('r', 'a', { criticality: 15 })]), 3);
  assert.equal(score([risk('r', 'a', { criticality: 25 })]), 5);
  assert.equal(score([risk('r1', 'a', { criticality: 4 }), risk('r2', 'a', { criticality: 20 })]), 4, 'le risque le plus fort compte');
  assert.equal(score([risk('r', 'a', { criticality: 25, status: 'closed' }), risk('r2', 'a', { criticality: 25, deletedAt: 'x' })]), 1);
  assert.equal(score([risk('o', 'a', { criticality: 25, kind: 'opportunity' })]), 1, 'une opportunité n’alourdit pas le risque');
});

test('score budgétaire 1–5 : tranche relative du budget prévu au sein du périmètre', () => {
  const projects = Array.from({ length: 5 }, (_, i) => project(`p${i}`, { budget: { planned: money((i + 1) * 10_000) } }));
  const scores = budgetScores(projects);
  assert.deepEqual(
    projects.map((p) => scores.get(p.id)),
    [1, 2, 3, 4, 5],
  );
  assert.equal(budgetScores([project('solo')]).get('solo'), 3, 'un seul projet : valeur neutre');
  assert.equal(budgetScores([project('a', { budget: undefined }), project('b')]).get('a'), 3, 'sans budget : valeur neutre');
});

test('calcul du score : critères inversés (complexité, risque, budget), échelle 0–100', () => {
  const best = scoreProject({ value: 5, complexity: 1, risk: 1, budget: 1, urgency: 5 }, DEFAULT_WEIGHTS);
  const worst = scoreProject({ value: 1, complexity: 5, risk: 5, budget: 5, urgency: 1 }, DEFAULT_WEIGHTS);
  const mid = scoreProject({ value: 3, complexity: 3, risk: 3, budget: 3, urgency: 3 }, DEFAULT_WEIGHTS);
  assert.deepEqual([best.total, worst.total, mid.total], [100, 0, 50]);
  assert.equal(
    scoreProject({ value: 5, complexity: 5, risk: 5, budget: 5, urgency: 1 }, { value: 100, complexity: 0, risk: 0, budget: 0, urgency: 0 })
      .total,
    100,
    'seul le poids actif compte',
  );
});

test('classement : score décroissant, rang, détail par critère', () => {
  const projects = [project('a'), project('b'), project('c')];
  const entries = [
    entry('a', { scores: { value: 5, complexity: 2, urgency: 4 } }),
    entry('b', { scores: { value: 2, complexity: 4, urgency: 2 } }),
    entry('c', { scores: { value: 4, complexity: 3, urgency: 3 } }),
  ];
  const ranking = rankProjects({ projects, entries, risks: [], matrix: DEFAULT_GOVERNANCE, weights: DEFAULT_WEIGHTS });
  assert.deepEqual(
    ranking.map((r) => [r.projectId, r.rank]),
    [
      ['a', 1],
      ['c', 2],
      ['b', 3],
    ],
  );
  assert.ok(ranking[0].total > ranking[1].total && ranking[1].total > ranking[2].total);
  assert.deepEqual(Object.keys(ranking[0].criteria), ['value', 'complexity', 'risk', 'budget', 'urgency']);
});

test('classement : le risque du projet pèse (calculé), les poids reconfigurent l’ordre', () => {
  const projects = [project('a'), project('b')];
  const entries = [
    entry('a', { scores: { value: 3, complexity: 3, urgency: 3 } }),
    entry('b', { scores: { value: 3, complexity: 3, urgency: 3 } }),
  ];
  const risks = [risk('r', 'a', { criticality: 25 })];
  const base = rankProjects({ projects, entries, risks, matrix: DEFAULT_GOVERNANCE, weights: DEFAULT_WEIGHTS });
  assert.deepEqual(
    base.map((r) => r.projectId),
    ['b', 'a'],
  );
  const ignoreRisk = rankProjects({
    projects,
    entries,
    risks,
    matrix: DEFAULT_GOVERNANCE,
    weights: { value: 50, complexity: 0, risk: 0, budget: 0, urgency: 50 },
  });
  assert.equal(ignoreRisk[0].total, ignoreRisk[1].total);
  assert.deepEqual(
    ignoreRisk.map((r) => r.projectId),
    ['a', 'b'],
    'égalité : ordre alphabétique stable',
  );
});

test('scores non saisis : valeur neutre (3) signalée comme manquante', () => {
  const [r] = rankProjects({ projects: [project('a')], entries: [], risks: [], matrix: DEFAULT_GOVERNANCE, weights: DEFAULT_WEIGHTS });
  assert.deepEqual([r.criteria.value, r.criteria.complexity, r.criteria.urgency], [3, 3, 3]);
  assert.deepEqual(r.missing, ['value', 'complexity', 'urgency']);
});
