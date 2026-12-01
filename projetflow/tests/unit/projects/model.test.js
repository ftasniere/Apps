import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUSES,
  PRIORITIES,
  labelOf,
  parseAmount,
  formatMoney,
  suggestCode,
  diffProjects,
  normalizeText,
  findDuplicateCodes,
  isClosed,
} from '../../../src/modules/projects/project-model.js';
import { makeProject } from '../../helpers/project-fixtures.js';

test('les dix statuts demandés, dans l’ordre du cycle de vie', () => {
  assert.deepEqual(
    STATUSES.map((s) => s.label),
    ['Idée', 'Étude', 'Validation', 'Lancé', 'En cours', 'En pause', 'En risque', 'Clôturé', 'Annulé', 'Archivé'],
  );
  assert.equal(labelOf(STATUSES, 'at_risk'), 'En risque');
  assert.equal(labelOf(PRIORITIES, 'critical'), 'Critique');
  assert.equal(isClosed('closed') && isClosed('cancelled') && isClosed('archived'), true);
  assert.equal(isClosed('in_progress'), false);
});

test('parseAmount : saisie française ou anglaise convertie en centimes, sans flottants', () => {
  assert.equal(parseAmount('1250'), 125_000);
  assert.equal(parseAmount('1 250,50'), 125_050);
  assert.equal(parseAmount('1250.5'), 125_050);
  assert.equal(parseAmount('0,07'), 7);
  assert.equal(parseAmount('19,99'), 1999);
  for (const bad of ['', 'abc', '-5', '1,234,5', '12,345', '1e3']) assert.ok(Number.isNaN(parseAmount(bad)), bad);
});

test('formatMoney : montant lisible avec devise', () => {
  assert.match(formatMoney({ amountMinor: 125_050, currency: 'EUR' }), /1\s?250,50\s?€/);
  assert.equal(formatMoney(undefined), '—');
});

test('suggestCode : séquence annuelle suivante, jamais de doublon', () => {
  assert.equal(suggestCode([], 2026), 'PRJ-2026-001');
  assert.equal(suggestCode([makeProject(1), makeProject(7), makeProject(3, { code: 'AUTRE' })], 2026), 'PRJ-2026-008');
  assert.equal(suggestCode([makeProject(5, { code: 'PRJ-2025-099' })], 2026), 'PRJ-2026-001');
});

test('diffProjects : seuls les champs modifiés, métadonnées ignorées', () => {
  const a = makeProject(1);
  const b = { ...a, name: 'Nouveau', updatedAt: 'x', updatedBy: 'y', budget: { ...a.budget, spent: { amountMinor: 1, currency: 'EUR' } } };
  const { oldValue, newValue } = diffProjects(a, b);
  assert.deepEqual(Object.keys(newValue).sort(), ['budget', 'name']);
  assert.equal(oldValue.name, 'Projet 1');
  assert.deepEqual(diffProjects(a, { ...a, updatedAt: 'z' }), { oldValue: {}, newValue: {} });
});

test('normalizeText et doublons de codes (insensibles à la casse, hors supprimés)', () => {
  assert.equal(normalizeText('  Étude Éco '), 'etude eco');
  const list = [
    makeProject(1),
    makeProject(2, { code: 'prj-2026-001' }),
    makeProject(3, { code: 'X', deletedAt: 'd' }),
    makeProject(4, { code: 'x' }),
  ];
  assert.deepEqual(findDuplicateCodes(list), ['PRJ-2026-001']);
});
