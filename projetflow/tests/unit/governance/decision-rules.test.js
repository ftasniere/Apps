import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDecision,
  isLocked,
  DECISION_STATUSES,
  applyOutcome,
  nextVersion,
} from '../../../src/modules/governance/decision-service.js';
import {
  validateChangeRequest,
  isEvaluationComplete,
  canDecide,
  nextStatuses,
  impactSummary,
  DIMENSIONS,
} from '../../../src/modules/governance/change-request-service.js';
import { decision, change, FULL_EVALUATION } from '../../helpers/governance-fixtures.js';

const ctx = { resourceIds: new Set(['res_1']) };
const dErr = (overrides) => validateDecision({ ...decision('d1'), ...overrides }, ctx).errors;

test('statuts de décision : en attente, approuvée, rejetée, reportée', () => {
  assert.deepEqual(
    DECISION_STATUSES.map((s) => s.code),
    ['pending', 'approved', 'rejected', 'deferred'],
  );
});

test('décision valide ; sujet obligatoire ; statut dans la liste', () => {
  assert.deepEqual(validateDecision(decision('d1'), ctx), { valid: true, errors: {} });
  assert.ok(dErr({ subject: '' }).subject);
  assert.ok(dErr({ status: 'zombie' }).status);
  assert.ok(dErr({ options: [{ id: 'o1', label: '' }] })['options.0.label']);
});

test('approuvée ou rejetée : décideur, date et décision obligatoires', () => {
  for (const status of ['approved', 'rejected']) {
    const e = dErr({ status });
    assert.ok(e.decidedById && e.decidedAt && e.outcome, status);
  }
  assert.deepEqual(dErr({ status: 'approved', decidedById: 'res_1', decidedAt: '2026-03-09', outcome: 'Validé' }), {});
  assert.ok(dErr({ status: 'approved', decidedById: 'res_X', decidedAt: '2026-03-09', outcome: 'x' }).decidedById);
  assert.ok(
    dErr({
      status: 'approved',
      decidedById: 'res_1',
      decidedAt: '2026-03-09',
      outcome: 'x',
      chosenOptionId: 'o9',
      options: [{ id: 'o1', label: 'A' }],
    }).chosenOptionId,
  );
});

test('reportée : nouvelle date d’examen obligatoire', () => {
  assert.ok(dErr({ status: 'deferred' }).deferredUntil);
  assert.deepEqual(dErr({ status: 'deferred', deferredUntil: '2026-04-01' }), {});
});

test('immutabilité : approuvée et rejetée sont verrouillées ; en attente et reportée restent modifiables', () => {
  assert.equal(isLocked(decision('d', { status: 'approved' })), true);
  assert.equal(isLocked(decision('d', { status: 'rejected' })), true);
  assert.equal(isLocked(decision('d', { status: 'pending' })), false);
  assert.equal(isLocked(decision('d', { status: 'deferred' })), false);
});

test('applyOutcome : renseigne le résultat sans toucher au reste', () => {
  const out = applyOutcome(decision('d1'), { outcome: 'approved', text: 'Validé', decidedById: 'res_1', date: '2026-03-09' });
  assert.deepEqual([out.status, out.outcome, out.decidedById, out.decidedAt], ['approved', 'Validé', 'res_1', '2026-03-09']);
  assert.equal(out.subject, 'Décision d1');
  assert.equal(
    applyOutcome(decision('d1'), { outcome: 'deferred', deferredUntil: '2026-04-01', text: 'Plus tard' }).deferredUntil,
    '2026-04-01',
  );
});

test('nouvelle version : copie du contenu, version + 1, liée à la précédente, en attente', () => {
  const locked = decision('d1', {
    status: 'approved',
    version: 2,
    rootId: 'd0',
    previousId: 'dprev',
    outcome: 'Validé',
    decidedById: 'res_1',
    decidedAt: '2026-03-02',
    options: [{ id: 'o1', label: 'A' }],
  });
  const v = nextVersion(locked, { id: 'd2' });
  assert.deepEqual([v.version, v.rootId, v.previousId, v.status, v.subject, v.id], [3, 'd0', 'd1', 'pending', 'Décision d1', 'd2']);
  for (const key of ['outcome', 'decidedById', 'decidedAt', 'chosenOptionId', 'supersededById']) assert.equal(v[key], undefined, key);
  assert.deepEqual(v.options, locked.options);
});

const evalErrs = (patch) =>
  Object.keys(validateChangeRequest({ ...change('c1'), evaluation: { ...FULL_EVALUATION, ...patch } }, ctx).errors);

test('analyse d’impact : cinq dimensions, niveau + description (sauf « aucun impact »)', () => {
  assert.deepEqual(
    DIMENSIONS.map((d) => d.code),
    ['scope', 'schedule', 'budget', 'risks', 'quality'],
  );
  assert.equal(isEvaluationComplete(FULL_EVALUATION), true);
  assert.equal(isEvaluationComplete(undefined), false);
  const { quality: _q, ...missing } = FULL_EVALUATION;
  assert.equal(isEvaluationComplete(missing), false);
  assert.equal(isEvaluationComplete({ ...FULL_EVALUATION, scope: { level: 'high', description: '' } }), false);
  assert.equal(isEvaluationComplete({ ...FULL_EVALUATION, scope: { level: 'none' } }), true);
  assert.equal(isEvaluationComplete({ ...FULL_EVALUATION, scope: { level: 'enorme', description: 'x' } }), false);
});

test('chiffrage : jours entiers, montant en centimes avec devise', () => {
  assert.ok(evalErrs({ schedule: { level: 'high', description: 'x', days: 1.5 } }).includes('evaluation.schedule.days'));
  assert.ok(
    evalErrs({ budget: { level: 'high', description: 'x', amountMinor: 10.5, currency: 'EUR' } }).includes('evaluation.budget.amountMinor'),
  );
  assert.ok(
    evalErrs({ budget: { level: 'high', description: 'x', amountMinor: 100, currency: 'euro' } }).includes('evaluation.budget.currency'),
  );
  assert.deepEqual(
    evalErrs({ budget: { level: 'low', description: 'Économie', amountMinor: -50_000, currency: 'EUR' } }),
    [],
    'une économie (montant négatif) est possible',
  );
});

test('une demande doit être évaluée avant décision', () => {
  assert.equal(canDecide(change('c', { status: 'submitted' })), false);
  assert.equal(canDecide(change('c', { status: 'draft', evaluation: FULL_EVALUATION })), false);
  assert.equal(canDecide(change('c', { status: 'evaluated' })), false, 'sans analyse complète');
  assert.equal(canDecide(change('c', { status: 'evaluated', evaluation: FULL_EVALUATION })), true);
  assert.equal(canDecide(change('c', { status: 'deferred', evaluation: FULL_EVALUATION })), true);
  assert.equal(canDecide(change('c', { status: 'approved', evaluation: FULL_EVALUATION })), false);
});

test('cycle de vie : transitions autorisées', () => {
  assert.deepEqual(nextStatuses('draft'), ['submitted', 'cancelled']);
  assert.deepEqual(nextStatuses('submitted'), ['evaluated', 'cancelled']);
  assert.deepEqual(nextStatuses('evaluated'), ['evaluated', 'approved', 'rejected', 'deferred', 'cancelled']);
  assert.deepEqual(nextStatuses('deferred'), ['evaluated', 'approved', 'rejected', 'deferred', 'cancelled']);
  assert.deepEqual([nextStatuses('approved'), nextStatuses('rejected'), nextStatuses('cancelled')], [[], [], []]);
});

test('synthèse d’impact : niveau global = le plus élevé, jours et montants cumulés', () => {
  const s = impactSummary(FULL_EVALUATION);
  assert.deepEqual([s.level, s.days, s.amountMinor, s.currency], ['medium', 3, 500_000, 'EUR']);
  assert.equal(impactSummary({ ...FULL_EVALUATION, scope: { level: 'high', description: 'x' } }).level, 'high');
  assert.equal(impactSummary(undefined).level, 'none');
});
