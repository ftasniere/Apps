import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRisk, validateAction, strategiesFor, STRATEGIES, RISK_STATUSES } from '../../../src/modules/governance/risk-model.js';
import { DEFAULT_GOVERNANCE } from '../../../src/modules/governance/risk-matrix.js';
import { risk, action } from '../../helpers/governance-fixtures.js';

const ctx = { matrix: DEFAULT_GOVERNANCE, resourceIds: new Set(['res_1', 'res_2']) };
const errs = (overrides) => validateRisk({ ...risk('r1'), ...overrides }, ctx).errors;

test('un risque valide est accepté', () => {
  assert.deepEqual(validateRisk(risk('r1'), ctx), { valid: true, errors: {} });
});

test('champs obligatoires, bornes et échelle', () => {
  assert.ok(errs({ title: '' }).title);
  assert.ok(errs({ title: 'x'.repeat(121) }).title);
  assert.ok(errs({ projectId: undefined }).projectId);
  for (const bad of [0, 6, 2.5, '3']) assert.ok(errs({ probability: bad }).probability, `P=${bad}`);
  for (const bad of [0, 6]) assert.ok(errs({ impact: bad }).impact, `I=${bad}`);
});

test('criticité fournie incohérente refusée (elle est toujours probabilité × impact)', () => {
  assert.ok(errs({ criticality: 99 }).criticality);
  assert.equal(errs({ criticality: 12 }).criticality, undefined);
});

test('stratégies : éviter, réduire, transférer, accepter pour une menace ; exploiter, partager, accepter pour une opportunité', () => {
  assert.deepEqual(
    STRATEGIES.map((s) => s.code),
    ['avoid', 'mitigate', 'transfer', 'accept', 'exploit', 'share'],
  );
  assert.deepEqual(
    strategiesFor('risk').map((s) => s.code),
    ['avoid', 'mitigate', 'transfer', 'accept'],
  );
  assert.deepEqual(
    strategiesFor('opportunity').map((s) => s.code),
    ['exploit', 'share', 'accept'],
  );
  assert.ok(errs({ kind: 'risk', strategy: 'exploit' }).strategy);
  assert.ok(errs({ kind: 'opportunity', strategy: 'avoid' }).strategy);
  assert.equal(errs({ kind: 'opportunity', strategy: 'exploit' }).strategy, undefined);
  assert.ok(errs({ kind: 'autre' }).kind);
});

test('statut, responsable, revue, résiduel', () => {
  assert.deepEqual(
    RISK_STATUSES.map((s) => s.code),
    ['open', 'in_progress', 'occurred', 'closed'],
  );
  assert.ok(errs({ status: 'zombie' }).status);
  assert.match(errs({ ownerId: 'res_X' }).ownerId, /introuvable/);
  assert.ok(errs({ reviewDate: '09/03/2026' }).reviewDate);
  assert.ok(errs({ residual: { probability: 9, impact: 1 } }).residual);
  assert.equal(errs({ residual: { probability: 1, impact: 2 } }).residual, undefined);
});

test('risque clos : motif de clôture obligatoire', () => {
  assert.ok(errs({ status: 'closed' }).closureReason);
  assert.equal(errs({ status: 'closed', closureReason: 'Risque écarté' }).closureReason, undefined);
});

test('action : responsable et échéance OBLIGATOIRES', () => {
  const v = (a) => validateAction(a, ctx).errors;
  assert.deepEqual(validateAction(action('a1'), ctx), { valid: true, errors: {} });
  assert.match(v(action('a1', { ownerId: undefined })).ownerId, /responsable/i);
  assert.match(v(action('a1', { dueDate: undefined })).dueDate, /échéance/i);
  assert.ok(v(action('a1', { dueDate: '20/03/2026' })).dueDate);
  assert.ok(v(action('a1', { title: '' })).title);
  assert.ok(v(action('a1', { status: 'zombie' })).status);
  assert.ok(v(action('a1', { ownerId: 'res_X' })).ownerId);
});

test('les actions du risque sont validées avec lui', () => {
  assert.ok(errs({ actions: [action('a1'), action('a2', { ownerId: undefined })] })['actions.1.ownerId']);
  assert.ok(errs({ actions: 'oui' }).actions);
});
