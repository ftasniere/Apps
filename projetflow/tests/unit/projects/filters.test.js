import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterProjects, sortProjects, paginate, isLate, isAtRisk } from '../../../src/modules/projects/project-filters.js';
import { makeProject, money, TODAY } from '../../helpers/project-fixtures.js';

const P = [
  makeProject(1, {
    name: 'Refonte portail',
    status: 'in_progress',
    priority: 'high',
    managerId: 'res_A',
    plannedStart: '2026-01-05',
    plannedEnd: '2026-06-30',
    budget: { planned: money(5_000_000) },
  }),
  makeProject(2, {
    name: 'Étude migration',
    status: 'study',
    priority: 'low',
    managerId: 'res_B',
    plannedStart: '2026-04-01',
    plannedEnd: '2026-08-31',
    budget: { planned: money(500_000) },
  }),
  makeProject(3, {
    name: 'Déploiement réseau',
    status: 'at_risk',
    priority: 'critical',
    managerId: 'res_A',
    plannedStart: '2025-06-01',
    plannedEnd: '2026-02-15',
    budget: { planned: money(20_000_000) },
  }),
  makeProject(4, { name: 'Audit sécurité', status: 'closed', priority: 'medium', managerId: 'res_B', plannedEnd: '2026-01-31' }),
  makeProject(5, { name: 'Ancien projet', status: 'archived', managerId: 'res_A' }),
  makeProject(6, { name: 'Projet supprimé', deletedAt: '2026-02-01T00:00:00Z' }),
];
const ids = (list) => list.map((p) => Number(p.code.slice(-3)));
const run = (criteria) => ids(filterProjects(P, criteria, { today: TODAY }));

test('par défaut : ni archivés ni supprimés ; option pour inclure les archivés', () => {
  assert.deepEqual(run({}), [1, 2, 3, 4]);
  assert.deepEqual(run({ includeArchived: true }), [1, 2, 3, 4, 5]);
});

test('filtre par statut (plusieurs valeurs)', () => {
  assert.deepEqual(run({ statuses: ['study', 'at_risk'] }), [2, 3]);
});

test('filtre par responsable et par priorité', () => {
  assert.deepEqual(run({ managerId: 'res_B' }), [2, 4]);
  assert.deepEqual(run({ priorities: ['high', 'critical'] }), [1, 3]);
});

test('filtre par période : projets dont la période prévue chevauche l’intervalle', () => {
  assert.deepEqual(run({ dateFrom: '2026-07-01', dateTo: '2026-12-31' }), [2]);
  assert.deepEqual(run({ dateFrom: '2026-07-01' }), [2]);
  assert.deepEqual(run({ dateTo: '2025-12-31' }), [3]);
});

test('filtre par budget prévu (centimes)', () => {
  assert.deepEqual(run({ budgetMin: 1_000_000, budgetMax: 10_000_000 }), [1, 4]);
  assert.deepEqual(run({ budgetMin: 10_000_000 }), [3]);
  assert.deepEqual(run({ budgetMax: 600_000 }), [2]);
});

test('filtres rapides : en retard, à risque', () => {
  assert.deepEqual(run({ late: true }), [3]);
  assert.deepEqual(run({ atRisk: true }), [3]);
  assert.equal(isLate(P[3], TODAY), false, 'un projet clos n’est jamais en retard');
  assert.equal(isLate(makeProject(9, { plannedEnd: '2026-03-02' }), TODAY), false, 'pas en retard le jour de l’échéance');
  assert.equal(isAtRisk(makeProject(9, { health: 'red' })), true);
});

test('recherche par nom et par code, sans accents ni casse, multi-termes', () => {
  assert.deepEqual(run({ text: 'etude' }), [2]);
  assert.deepEqual(run({ text: 'REFONTE' }), [1]);
  assert.deepEqual(run({ text: 'prj-2026-003' }), [3]);
  assert.deepEqual(run({ text: '003' }), [3]);
  assert.deepEqual(run({ text: 'portail refonte' }), [1]);
  assert.deepEqual(run({ text: 'inexistant' }), []);
});

test('combinaison de critères', () => {
  assert.deepEqual(run({ managerId: 'res_A', priorities: ['critical'], late: true }), [3]);
});

test('tri : nom, statut (cycle de vie), priorité, échéance, budget, direction', () => {
  const sort = (key, direction = 'asc') => ids(sortProjects(P.slice(0, 4), { key, direction }, { managerName: (id) => id }));
  assert.deepEqual(sort('name'), [4, 3, 2, 1]);
  assert.deepEqual(sort('name', 'desc'), [1, 2, 3, 4]);
  assert.deepEqual(sort('status'), [2, 1, 3, 4]);
  assert.deepEqual(sort('priority', 'desc'), [3, 1, 4, 2]);
  assert.deepEqual(sort('plannedEnd'), [4, 3, 1, 2]);
  assert.deepEqual(sort('budget', 'desc'), [3, 1, 4, 2]);
});

test('tri stable et sans mutation de la liste d’origine', () => {
  const same = [makeProject(1, { name: 'A' }), makeProject(2, { name: 'A' }), makeProject(3, { name: 'A' })];
  assert.deepEqual(ids(sortProjects(same, { key: 'name' }, {})), [1, 2, 3]);
  const copy = [...P];
  sortProjects(P, { key: 'name' }, {});
  assert.deepEqual(P, copy);
});

test('pagination progressive : pages de 20, reste à afficher', () => {
  const many = Array.from({ length: 45 }, (_, i) => makeProject(i + 1));
  const first = paginate(many, { page: 1, size: 20 });
  assert.deepEqual([first.items.length, first.total, first.remaining, first.hasMore], [20, 45, 25, true]);
  const third = paginate(many, { page: 3, size: 20 });
  assert.deepEqual([third.items.length, third.remaining, third.hasMore], [45, 0, false]);
});
