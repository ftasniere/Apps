import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GOVERNANCE,
  criticality,
  levelOf,
  isAlerting,
  criticalThreshold,
  validateMatrix,
  matrixCells,
  resolveMatrix,
  fitsScale,
} from '../../../src/modules/governance/risk-matrix.js';

test('criticité = probabilité × impact', () => {
  assert.equal(criticality(3, 4), 12);
  assert.equal(criticality(5, 5), 25);
  assert.equal(criticality(1, 1), 1);
});

test('matrice par défaut : 5 × 5, quatre niveaux 1 / 5 / 10 / 15', () => {
  assert.equal(DEFAULT_GOVERNANCE.probability.length, 5);
  assert.equal(DEFAULT_GOVERNANCE.impact.length, 5);
  assert.deepEqual(
    DEFAULT_GOVERNANCE.levels.map((l) => [l.code, l.min]),
    [
      ['low', 1],
      ['medium', 5],
      ['high', 10],
      ['critical', 15],
    ],
  );
  assert.deepEqual(validateMatrix(DEFAULT_GOVERNANCE), {});
});

test('niveau d’un score selon les seuils', () => {
  const m = DEFAULT_GOVERNANCE;
  assert.deepEqual(
    [1, 4, 5, 9, 10, 14, 15, 25].map((s) => levelOf(m, s).code),
    ['low', 'low', 'medium', 'medium', 'high', 'high', 'critical', 'critical'],
  );
});

test('dépassement de seuil : le niveau d’alerte est paramétrable', () => {
  assert.equal(isAlerting(DEFAULT_GOVERNANCE, 14), false);
  assert.equal(isAlerting(DEFAULT_GOVERNANCE, 15), true);
  const stricter = { ...DEFAULT_GOVERNANCE, alertLevel: 'high' };
  assert.equal(isAlerting(stricter, 10), true);
  assert.equal(criticalThreshold(stricter), 10);
  assert.equal(criticalThreshold(undefined), 15, 'sans réglage enregistré : valeur par défaut');
});

test('seuils modifiés : le même score change de niveau, sans réécrire les risques', () => {
  const custom = {
    ...DEFAULT_GOVERNANCE,
    levels: [
      { code: 'low', label: 'Faible', min: 1 },
      { code: 'critical', label: 'Critique', min: 8 },
    ],
    alertLevel: 'critical',
  };
  assert.equal(levelOf(custom, 12).code, 'critical');
  assert.equal(levelOf(DEFAULT_GOVERNANCE, 12).code, 'high');
  assert.equal(isAlerting(custom, 8), true);
});

test('grille de la matrice : une cellule par couple probabilité × impact, avec score et niveau', () => {
  const cells = matrixCells(DEFAULT_GOVERNANCE);
  assert.equal(cells.length, 25);
  const c = cells.find((x) => x.probability === 4 && x.impact === 4);
  assert.deepEqual([c.score, c.level.code], [16, 'critical']);
  const three = matrixCells({
    ...DEFAULT_GOVERNANCE,
    probability: DEFAULT_GOVERNANCE.probability.slice(0, 3),
    impact: DEFAULT_GOVERNANCE.impact.slice(0, 3),
  });
  assert.equal(three.length, 9);
});

test('validation de la matrice : tailles, libellés, seuils, niveau d’alerte, délais', () => {
  const bad = (patch) => validateMatrix({ ...DEFAULT_GOVERNANCE, ...patch });
  assert.ok(bad({ probability: DEFAULT_GOVERNANCE.probability.slice(0, 1) }).probability);
  assert.ok(bad({ impact: Array.from({ length: 8 }, (_, i) => ({ level: i + 1, label: `n${i}` })) }).impact);
  assert.ok(
    bad({
      probability: [
        { level: 1, label: '' },
        { level: 2, label: 'B' },
      ],
    }).probability,
  );
  assert.ok(
    bad({
      probability: [
        { level: 1, label: 'A' },
        { level: 3, label: 'B' },
      ],
    }).probability,
    'niveaux consécutifs',
  );
  assert.ok(
    bad({
      levels: [
        { code: 'low', label: 'F', min: 2 },
        { code: 'critical', label: 'C', min: 9 },
      ],
    }).levels,
    'le premier seuil vaut 1',
  );
  assert.ok(
    bad({
      levels: [
        { code: 'a', label: 'A', min: 1 },
        { code: 'b', label: 'B', min: 1 },
      ],
    }).levels,
    'seuils croissants',
  );
  assert.ok(
    bad({
      levels: [
        { code: 'a', label: 'A', min: 1 },
        { code: 'b', label: 'B', min: 99 },
      ],
    }).levels,
    'seuil au-delà du score maximal',
  );
  assert.ok(
    bad({
      levels: [
        { code: 'Bad Code', label: 'A', min: 1 },
        { code: 'b', label: 'B', min: 5 },
      ],
    }).levels,
  );
  assert.ok(bad({ alertLevel: 'inconnu' }).alertLevel);
  assert.ok(bad({ alerts: { ...DEFAULT_GOVERNANCE.alerts, pendingDecisionDays: 0 } }).alerts);
});

test('resolveMatrix : réglage enregistré ou valeur par défaut', () => {
  assert.equal(resolveMatrix(undefined), DEFAULT_GOVERNANCE);
  const stored = { ...DEFAULT_GOVERNANCE, alertLevel: 'high' };
  assert.equal(resolveMatrix(stored).alertLevel, 'high');
});

test('compatibilité d’une valeur avec l’échelle', () => {
  assert.equal(fitsScale(DEFAULT_GOVERNANCE, 5, 5), true);
  assert.equal(fitsScale(DEFAULT_GOVERNANCE, 6, 1), false);
  assert.equal(fitsScale(DEFAULT_GOVERNANCE, 0, 1), false);
  assert.equal(fitsScale(DEFAULT_GOVERNANCE, 2.5, 1), false);
});
