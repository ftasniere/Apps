import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRows, applyFilters, groupRows, DIMENSIONS } from '../../../src/modules/portfolio/portfolio-filters.js';
import { DEFAULT_GOVERNANCE } from '../../../src/modules/governance/risk-matrix.js';
import { project, risk, entry, objective } from '../../helpers/portfolio-fixtures.js';

const data = () => ({
  projects: [
    project('a', { name: 'Refonte portail', plannedStart: '2026-02-01', managerId: 'res_1' }),
    project('b', { name: 'Migration cloud', plannedStart: '2025-06-01', status: 'at_risk', managerId: 'res_2' }),
    project('c', { name: 'Audit sécurité', plannedStart: '2026-09-01', status: 'closed', managerId: 'res_1' }),
    project('d', { name: 'Hors portefeuille', managerId: 'res_2' }),
  ],
  entries: [
    entry('a', { portfolioId: 'pfl_1', programId: 'prg_1', directionId: 'dir_1', objectiveIds: ['o1'] }),
    entry('b', { portfolioId: 'pfl_1', programId: 'prg_2', directionId: 'dir_2', objectiveIds: ['o1', 'o2'] }),
    entry('c', { portfolioId: 'pfl_2', programId: 'prg_3', directionId: 'dir_1', objectiveIds: [] }),
  ],
  portfolios: [
    { id: 'pfl_1', name: 'Transformation' },
    { id: 'pfl_2', name: 'Sécurité' },
  ],
  programs: [
    { id: 'prg_1', name: 'Digital', portfolioId: 'pfl_1' },
    { id: 'prg_2', name: 'Infra', portfolioId: 'pfl_1' },
    { id: 'prg_3', name: 'SSI', portfolioId: 'pfl_2' },
  ],
  directions: [
    { id: 'dir_1', name: 'DSI' },
    { id: 'dir_2', name: 'Finance' },
  ],
  objectives: [objective('o1'), objective('o2')],
  risks: [risk('r1', 'a', { criticality: 20 }), risk('r2', 'b', { criticality: 8 })],
  matrix: DEFAULT_GOVERNANCE,
});
const ids = (rows) => rows.map((r) => r.project.id);

test('lignes enrichies : rattachement, libellés, niveau de risque maximal ; les projets non rattachés restent présents', () => {
  const rows = buildRows(data());
  const a = rows.find((r) => r.project.id === 'a');
  assert.deepEqual(
    [a.portfolio.name, a.program.name, a.direction.name, a.objectives.length, a.riskLevel, a.year],
    ['Transformation', 'Digital', 'DSI', 1, 'critical', 2026],
  );
  const b = rows.find((r) => r.project.id === 'b');
  assert.deepEqual([b.riskLevel, b.year], ['medium', 2025]);
  const d = rows.find((r) => r.project.id === 'd');
  assert.deepEqual([d.portfolio, d.direction, d.riskLevel], [undefined, undefined, 'none']);
});

test('filtres : portefeuille, programme, direction, année, statut, responsable, risque, objectif', () => {
  const rows = buildRows(data());
  assert.deepEqual(ids(applyFilters(rows, { portfolioId: 'pfl_1' })), ['a', 'b']);
  assert.deepEqual(ids(applyFilters(rows, { programId: 'prg_2' })), ['b']);
  assert.deepEqual(ids(applyFilters(rows, { directionId: 'dir_1' })), ['a', 'c']);
  assert.deepEqual(ids(applyFilters(rows, { year: 2025 })), ['b']);
  assert.deepEqual(ids(applyFilters(rows, { statuses: ['at_risk', 'closed'] })), ['b', 'c']);
  assert.deepEqual(ids(applyFilters(rows, { managerId: 'res_2' })), ['b', 'd']);
  assert.deepEqual(ids(applyFilters(rows, { riskLevels: ['critical'] })), ['a']);
  assert.deepEqual(ids(applyFilters(rows, { riskLevels: ['none'] })), ['c', 'd']);
  assert.deepEqual(ids(applyFilters(rows, { objectiveId: 'o2' })), ['b']);
  assert.deepEqual(ids(applyFilters(rows, { unlinked: true })), ['d']);
});

test('filtres : recherche texte insensible à la casse et aux accents, combinaison de critères, aucun critère', () => {
  const rows = buildRows(data());
  assert.deepEqual(ids(applyFilters(rows, { text: 'SECURITE' })), ['c']);
  assert.deepEqual(ids(applyFilters(rows, { text: 'refonte', portfolioId: 'pfl_1' })), ['a']);
  assert.deepEqual(ids(applyFilters(rows, { portfolioId: 'pfl_1', statuses: ['closed'] })), []);
  assert.equal(applyFilters(rows, {}).length, 4);
  assert.equal(applyFilters(rows, undefined).length, 4);
  assert.equal(applyFilters(rows, { statuses: [], riskLevels: [] }).length, 4, 'listes vides = pas de filtre');
});

test('regroupement par direction, programme, portefeuille, année, statut, responsable, risque', () => {
  const rows = buildRows(data());
  assert.deepEqual(
    DIMENSIONS.map((d) => d.code),
    ['direction', 'program', 'portfolio', 'year', 'status', 'manager', 'risk'],
  );
  const by = (dim) => groupRows(rows, dim, { managerName: (id) => `Resp ${id}` }).map((g) => [g.label, g.rows.length]);
  assert.deepEqual(by('direction'), [
    ['DSI', 2],
    ['Finance', 1],
    ['Sans direction', 1],
  ]);
  assert.deepEqual(by('year'), [
    ['2025', 1],
    ['2026', 3],
  ]);
  assert.deepEqual(by('manager'), [
    ['Resp res_1', 2],
    ['Resp res_2', 2],
  ]);
  assert.deepEqual(
    by('risk').map(([l]) => l),
    ['Critique', 'Moyen', 'Aucun risque'],
  );
  assert.deepEqual(by('portfolio'), [
    ['Transformation', 2],
    ['Sécurité', 1],
    ['Sans portefeuille', 1],
  ]);
});

test('un lien vers un élément supprimé ou archivé ne casse pas la lecture', () => {
  const d = data();
  d.portfolios = [];
  const rows = buildRows(d);
  assert.equal(rows.find((r) => r.project.id === 'a').portfolio, undefined);
  assert.equal(rows.length, 4);
});
