import { test } from 'node:test';
import { validateValues } from '../../../src/modules/settings/custom-field-rules.js';
import assert from 'node:assert/strict';
import { validateProject, PROJECT_REQUIRED_FIELDS } from '../../../src/modules/projects/project-validator.js';
import { projectInput, money } from '../../helpers/project-fixtures.js';

const ctx = { resourceIds: new Set(['res_M', 'res_S', 'res_T']), customFields: [], otherCodes: [] };
const check = (overrides, context = ctx) => validateProject(projectInput('res_M', overrides), context);
const errorOf = (overrides, field, context) => check(overrides, context).errors[field];

test('un projet valide est accepté', () => {
  const r = check({ sponsorId: 'res_S', team: [{ resourceId: 'res_T', role: 'Analyste' }] });
  assert.deepEqual(r, { valid: true, errors: {} });
});

test('champs obligatoires', () => {
  assert.deepEqual([...PROJECT_REQUIRED_FIELDS].sort(), ['code', 'managerId', 'name', 'priority', 'status']);
  const r = validateProject({}, ctx);
  assert.equal(r.valid, false);
  for (const f of PROJECT_REQUIRED_FIELDS) assert.match(r.errors[f], /obligatoire/, f);
});

test('listes déroulantes : valeurs hors énumération rejetées', () => {
  for (const [field, value] of [
    ['status', 'inconnu'],
    ['priority', 'urgente'],
    ['health', 'bleu'],
    ['phase', 'x'],
    ['visibility', 'tous'],
  ]) {
    assert.ok(errorOf({ [field]: value }, field), field);
  }
});

test('code : format et unicité insensible à la casse', () => {
  assert.ok(errorOf({ code: 'a b' }, 'code'));
  assert.match(errorOf({ code: 'prj-2026-001' }, 'code', { ...ctx, otherCodes: ['PRJ-2026-001'] }), /déjà utilisé/);
  assert.equal(errorOf({ code: 'PRJ-2026-002' }, 'code', { ...ctx, otherCodes: ['PRJ-2026-001'] }), undefined);
});

test('dates : format ISO réel et cohérence début ≤ fin', () => {
  assert.match(errorOf({ plannedStart: '05/01/2026' }, 'plannedStart'), /AAAA-MM-JJ/);
  assert.ok(errorOf({ plannedStart: '2026-02-30' }, 'plannedStart'), 'jour inexistant');
  assert.match(errorOf({ plannedStart: '2026-10-01', plannedEnd: '2026-09-30' }, 'plannedEnd'), /antérieure/);
  assert.match(errorOf({ actualStart: '2026-03-01', actualEnd: '2026-02-01' }, 'actualEnd'), /antérieure/);
  assert.equal(errorOf({ plannedStart: '2026-01-01', plannedEnd: '2026-01-01' }, 'plannedEnd'), undefined);
});

test('montants : centimes entiers positifs, devise cohérente', () => {
  assert.ok(errorOf({ budget: { planned: money(-1) } }, 'budget.planned'));
  assert.ok(errorOf({ budget: { planned: money(10.5) } }, 'budget.planned'));
  assert.ok(errorOf({ budget: { planned: { amountMinor: '100', currency: 'EUR' } } }, 'budget.planned'));
  assert.ok(errorOf({ budget: { planned: { amountMinor: 1, currency: 'euro' } } }, 'budget.planned'));
  assert.match(errorOf({ budget: { planned: money(1, 'EUR'), spent: money(1, 'USD') } }, 'budget.spent'), /même devise/);
  assert.equal(check({ budget: { planned: money(0) } }).valid, true);
});

test('avancement : entier de 0 à 100', () => {
  for (const bad of [-1, 101, 50.5, '50']) assert.ok(errorOf({ progress: bad }, 'progress'), String(bad));
  for (const ok of [0, 100]) assert.equal(errorOf({ progress: ok }, 'progress'), undefined);
});

test('références : chef de projet, sponsor et équipe doivent exister', () => {
  assert.match(errorOf({ managerId: 'res_X' }, 'managerId'), /introuvable/);
  assert.match(errorOf({ sponsorId: 'res_X' }, 'sponsorId'), /introuvable/);
  assert.match(errorOf({ team: [{ resourceId: 'res_X', role: 'a' }] }, 'team.0.resourceId'), /introuvable/);
  assert.match(errorOf({ team: [{ resourceId: 'res_T' }, { resourceId: 'res_T' }] }, 'team.1.resourceId'), /déjà dans l’équipe/);
});

test('cadrage : listes de textes, livrables et critères d’acceptation', () => {
  assert.ok(errorOf({ objectives: ['ok', ''] }, 'objectives.1'));
  assert.ok(errorOf({ objectives: 'texte' }, 'objectives'));
  assert.ok(errorOf({ deliverables: [{ id: 'd1', name: '' }] }, 'deliverables.0.name'));
  assert.ok(errorOf({ deliverables: [{ id: 'd1', name: 'Doc', dueDate: 'demain' }] }, 'deliverables.0.dueDate'));
  assert.ok(errorOf({ acceptanceCriteria: [{ id: 'a1', text: '' }] }, 'acceptanceCriteria.0.text'));
  assert.equal(
    check({
      deliverables: [{ id: 'd1', name: 'Dossier', dueDate: '2026-06-01' }],
      acceptanceCriteria: [{ id: 'a1', text: 'Recette signée' }],
    }).valid,
    true,
  );
});

test('champs personnalisés : contrôlés par les règles de paramétrage (le validateur de projet ne les connaît plus)', () => {
  const defs = [
    { id: 'cfd_1', entity: 'project', key: 'cost_center', label: 'Centre de coût', type: 'text', required: true, active: true },
    { id: 'cfd_2', entity: 'project', key: 'sites', label: 'Sites', type: 'number', active: true },
    { id: 'cfd_3', entity: 'project', key: 'go_live', label: 'Mise en service', type: 'date', active: true },
    { id: 'cfd_4', entity: 'project', key: 'domain', label: 'Domaine', type: 'list', options: ['RH', 'Finance'], active: true },
    { id: 'cfd_5', entity: 'project', key: 'old', label: 'Ancien', type: 'text', active: false },
  ];
  const run = (custom) => validateValues('project', custom, defs, {});
  assert.match(run({})['custom.cost_center'], /obligatoire/);
  assert.deepEqual(run({ cost_center: 'CC-12', sites: 3, go_live: '2026-06-01', domain: 'RH', old: 'valeur historique' }), {});
  assert.ok(run({ cost_center: 'x', sites: 'trois' })['custom.sites']);
  assert.ok(run({ cost_center: 'x', go_live: '1/6/2026' })['custom.go_live']);
  assert.ok(run({ cost_center: 'x', domain: 'Achats' })['custom.domain']);
  assert.match(run({ cost_center: 'x', inconnu: 1 })['custom.inconnu'], /inconnu/);
});

test('longueurs maximales', () => {
  assert.ok(errorOf({ name: 'x'.repeat(121) }, 'name'));
  assert.ok(errorOf({ description: 'x'.repeat(5001) }, 'description'));
});
