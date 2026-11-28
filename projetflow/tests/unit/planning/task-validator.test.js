import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTask, validateMilestone } from '../../../src/modules/planning/task-validator.js';

const ctx = { resourceIds: new Set(['res_1']), statusCodes: new Set(['todo', 'in_progress', 'done']), phaseIds: new Set(['ph1']) };
const base = {
  projectId: 'prj_X',
  name: 'Rédiger',
  kind: 'task',
  mode: 'auto',
  durationDays: 3,
  status: 'todo',
  priority: 'medium',
  progress: 0,
};
const errs = (overrides, c = ctx) => validateTask({ ...base, ...overrides }, c).errors;

test('une tâche valide est acceptée', () => {
  assert.deepEqual(
    validateTask({ ...base, assigneeId: 'res_1', parentId: 'ph1', labels: ['api'], start: '2026-03-02', end: '2026-03-04' }, ctx),
    { valid: true, errors: {} },
  );
});

test('champs obligatoires et bornes', () => {
  assert.ok(errs({ name: '' }).name);
  assert.ok(errs({ name: 'x'.repeat(121) }).name);
  assert.ok(errs({ projectId: undefined }).projectId);
  for (const bad of [0, -1, 1.5, '3', 5001]) assert.ok(errs({ durationDays: bad }).durationDays, String(bad));
  for (const bad of [-1, 101, 50.5]) assert.ok(errs({ progress: bad }).progress, String(bad));
});

test('listes déroulantes : statut du workflow, priorité, mode, type de contrainte', () => {
  assert.ok(errs({ status: 'inconnu' }).status);
  assert.ok(errs({ priority: 'urgente' }).priority);
  assert.ok(errs({ mode: 'semi' }).mode);
  assert.ok(errs({ constraint: { type: 'alap', date: '2026-03-02' } })['constraint.type']);
});

test('dates : format ISO, début ≤ fin ; mode manuel : début obligatoire', () => {
  assert.ok(errs({ start: '2/3/2026' }).start);
  assert.match(errs({ start: '2026-03-05', end: '2026-03-02' }).end, /antérieure/);
  assert.ok(errs({ mode: 'manual' }).start);
  assert.equal(errs({ mode: 'manual', start: '2026-03-02' }).start, undefined);
});

test('contraintes : date obligatoire (hors « dès que possible »)', () => {
  assert.ok(errs({ constraint: { type: 'snet' } })['constraint.date']);
  assert.ok(errs({ constraint: { type: 'fnlt', date: 'demain' } })['constraint.date']);
  assert.equal(errs({ constraint: { type: 'asap' } })['constraint.date'], undefined);
  assert.equal(errs({ constraint: { type: 'mso', date: '2026-03-10' } })['constraint.date'], undefined);
});

test('références : responsable existant, phase parente existante, étiquettes', () => {
  assert.match(errs({ assigneeId: 'res_X' }).assigneeId, /introuvable/);
  assert.match(errs({ parentId: 'tsk_X' }).parentId, /phase/);
  assert.ok(errs({ labels: 'api' }).labels);
  assert.ok(errs({ labels: ['x'.repeat(31)] })['labels.0']);
  assert.ok(errs({ labels: Array.from({ length: 11 }, (_, i) => `l${i}`) }).labels);
});

test('phase : pas de durée, pas de dépendance, pas de parent', () => {
  assert.deepEqual(validateTask({ projectId: 'p', name: 'Phase 1', kind: 'phase' }, ctx), { valid: true, errors: {} });
  assert.ok(validateTask({ projectId: 'p', name: 'Phase', kind: 'phase', parentId: 'ph1' }, ctx).errors.parentId);
  assert.ok(
    validateTask({ projectId: 'p', name: 'Phase', kind: 'phase', dependencies: [{ taskId: 'a', type: 'FS', lagDays: 0 }] }, ctx).errors
      .dependencies,
  );
});

test('jalon : nom, date ISO, statut, responsable', () => {
  const ok = { projectId: 'p', name: 'Livraison', date: '2026-03-20', status: 'todo' };
  assert.equal(validateMilestone(ok, ctx).valid, true);
  assert.ok(validateMilestone({ ...ok, name: '' }, ctx).errors.name);
  assert.ok(validateMilestone({ ...ok, date: '20/03/2026' }, ctx).errors.date);
  assert.ok(validateMilestone({ ...ok, ownerId: 'res_X' }, ctx).errors.ownerId);
  assert.ok(validateMilestone({ ...ok, mode: 'manual', date: undefined }, ctx).errors.date);
});
