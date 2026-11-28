import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePortfolio,
  validateProgram,
  validateInitiative,
  validateDirection,
  validateObjective,
  validateEntry,
  validateView,
  validateCriteria,
} from '../../../src/modules/portfolio/portfolio-rules.js';

const ctx = {
  resourceIds: new Set(['res_1']),
  portfolios: [{ id: 'pfl_1', active: true }],
  programs: [
    { id: 'prg_1', portfolioId: 'pfl_1' },
    { id: 'prg_9', portfolioId: 'pfl_9' },
  ],
  initiatives: [{ id: 'ini_1', programId: 'prg_1' }],
  directions: [{ id: 'dir_1', active: true }],
  objectives: [
    { id: 'obj_1', active: true },
    { id: 'obj_2', active: false },
  ],
};

test('portefeuille : nom obligatoire, responsable connu, année plausible', () => {
  assert.deepEqual(validatePortfolio({ name: 'Transformation', ownerId: 'res_1', year: 2026 }, ctx), {});
  assert.ok(validatePortfolio({ name: ' ' }, ctx).name);
  assert.ok(validatePortfolio({ name: 'x'.repeat(81) }, ctx).name);
  assert.ok(validatePortfolio({ name: 'X', ownerId: 'res_X' }, ctx).ownerId);
  assert.ok(validatePortfolio({ name: 'X', year: 1800 }, ctx).year);
  assert.ok(validatePortfolio({ name: 'X', status: 'zombie' }, ctx).status);
});

test('programme : rattaché à un portefeuille existant', () => {
  assert.deepEqual(validateProgram({ name: 'Digital', portfolioId: 'pfl_1' }, ctx), {});
  assert.ok(validateProgram({ name: 'Digital' }, ctx).portfolioId);
  assert.ok(validateProgram({ name: 'Digital', portfolioId: 'pfl_X' }, ctx).portfolioId);
  assert.ok(validateProgram({ name: '', portfolioId: 'pfl_1' }, ctx).name);
});

test('initiative : rattachée à un programme existant', () => {
  assert.deepEqual(validateInitiative({ name: 'Refonte', programId: 'prg_1' }, ctx), {});
  assert.ok(validateInitiative({ name: 'Refonte', programId: 'prg_X' }, ctx).programId);
});

test('direction et objectif stratégique : libellé, poids de 1 à 10', () => {
  assert.deepEqual(validateDirection({ name: 'DSI' }), {});
  assert.ok(validateDirection({ name: '' }).name);
  assert.deepEqual(validateObjective({ label: 'Croissance', weight: 8 }), {});
  assert.ok(validateObjective({ label: 'Croissance', weight: 0 }).weight);
  assert.ok(validateObjective({ label: 'Croissance', weight: 11 }).weight);
  assert.ok(validateObjective({ label: 'Croissance', weight: 2.5 }).weight);
  assert.ok(validateObjective({ label: '', weight: 3 }).label);
});

test('rattachement d’un projet : cohérence portefeuille / programme / initiative, direction, objectifs, scores 1–5', () => {
  const ok = {
    projectId: 'prj_1',
    portfolioId: 'pfl_1',
    programId: 'prg_1',
    initiativeId: 'ini_1',
    directionId: 'dir_1',
    objectiveIds: ['obj_1'],
    scores: { value: 4, complexity: 2, urgency: 5 },
  };
  assert.deepEqual(validateEntry(ok, ctx), {});
  assert.ok(validateEntry({ ...ok, portfolioId: undefined }, ctx).portfolioId);
  assert.ok(validateEntry({ ...ok, portfolioId: 'pfl_X' }, ctx).portfolioId);
  assert.match(validateEntry({ ...ok, programId: 'prg_9' }, ctx).programId, /portefeuille/i);
  assert.ok(validateEntry({ ...ok, programId: undefined }, ctx).initiativeId, 'une initiative exige son programme');
  assert.ok(validateEntry({ ...ok, directionId: 'dir_X' }, ctx).directionId);
  assert.ok(validateEntry({ ...ok, objectiveIds: ['obj_X'] }, ctx).objectiveIds);
  assert.ok(validateEntry({ ...ok, objectiveIds: ['obj_2'] }, ctx).objectiveIds, 'objectif archivé non sélectionnable');
  assert.ok(validateEntry({ ...ok, objectiveIds: ['obj_1', 'obj_1'] }, ctx).objectiveIds);
  for (const bad of [0, 6, 2.5, '3']) assert.ok(validateEntry({ ...ok, scores: { value: bad } }, ctx)['scores.value'], String(bad));
  assert.deepEqual(validateEntry({ ...ok, scores: {} }, ctx), {}, 'scores facultatifs');
});

test('critères de filtre : types, valeurs connues', () => {
  assert.deepEqual(
    validateCriteria({ portfolioId: 'pfl_1', statuses: ['in_progress'], riskLevels: ['critical'], year: 2026, text: 'x' }),
    {},
  );
  assert.ok(validateCriteria({ statuses: ['zombie'] }).statuses);
  assert.ok(validateCriteria({ riskLevels: ['extrême'] }).riskLevels);
  assert.ok(validateCriteria({ year: 'deux mille' }).year);
  assert.ok(validateCriteria({ inconnu: 1 }).inconnu);
});

test('filtre enregistré : nom, critères valides, partagé ou personnel', () => {
  assert.deepEqual(
    validateView({ name: 'Projets critiques', kind: 'portfolio', criteria: { riskLevels: ['critical'] }, shared: true }),
    {},
  );
  assert.ok(validateView({ name: '', kind: 'portfolio', criteria: {} }).name);
  assert.ok(validateView({ name: 'X', kind: 'autre', criteria: {} }).kind);
  assert.ok(validateView({ name: 'X', kind: 'portfolio', criteria: { statuses: ['zombie'] } }).criteria);
  assert.ok(validateView({ name: 'X', kind: 'portfolio', criteria: {}, shared: 'oui' }).shared);
});
