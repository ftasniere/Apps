import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTemplate, summarizeTemplate, applicationPlan, MAX_TASKS } from '../../../src/modules/settings/template-rules.js';
import { DEFAULT_GOVERNANCE } from '../../../src/modules/governance/risk-matrix.js';

const template = (extra = {}) => ({
  name: 'Projet logiciel',
  description: 'Cycle classique',
  project: { priority: 'high', objectives: ['Livrer'] },
  phases: [
    { key: 'cadrage', name: 'Cadrage' },
    { key: 'build', name: 'Réalisation' },
  ],
  tasks: [
    { key: 'analyse', name: 'Analyse', phaseKey: 'cadrage', durationDays: 3 },
    { key: 'dev', name: 'Développement', phaseKey: 'build', durationDays: 5, dependsOn: [{ key: 'analyse' }] },
    { key: 'recette', name: 'Recette', phaseKey: 'build', durationDays: 2, dependsOn: [{ key: 'dev', type: 'FS', lagDays: 1 }] },
  ],
  milestones: [{ key: 'go', name: 'Mise en production', afterTasks: ['recette'] }],
  risks: [{ key: 'delai', title: 'Dérive du délai', kind: 'risk', probability: 3, impact: 4, strategy: 'mitigate' }],
  documents: [{ key: 'cdc', title: 'Cahier des charges', type: 'spec' }],
  ...extra,
});
const problems = (t) => validateTemplate(t, { matrix: DEFAULT_GOVERNANCE }).join(' | ');

test('un modèle de projet complet est valide', () => {
  assert.deepEqual(validateTemplate(template(), { matrix: DEFAULT_GOVERNANCE }), []);
  assert.deepEqual(validateTemplate({ name: 'Minimal' }, { matrix: DEFAULT_GOVERNANCE }), [], 'tout élément est facultatif');
});

test('nom obligatoire, clés uniques et bien formées', () => {
  assert.match(problems(template({ name: ' ' })), /nom/i);
  assert.match(problems(template({ name: 'x'.repeat(81) })), /nom/i);
  const dup = template();
  dup.tasks[1].key = 'analyse';
  assert.match(problems(dup), /clé.*en double|en double.*clé/i);
  const bad = template();
  bad.phases[0].key = 'Mauvaise Clé';
  assert.match(problems(bad), /clé/i);
});

test('références : phase, prédécesseurs, jalons', () => {
  const t = template();
  t.tasks[0].phaseKey = 'fantome';
  assert.match(problems(t), /phase inconnue/i);
  const d = template();
  d.tasks[1].dependsOn = [{ key: 'inconnue' }];
  assert.match(problems(d), /prédécesseur inconnu/i);
  const s = template();
  s.tasks[0].dependsOn = [{ key: 'analyse' }];
  assert.match(problems(s), /elle-même|lui-même/i);
  const m = template();
  m.milestones[0].afterTasks = ['nope'];
  assert.match(problems(m), /tâche inconnue/i);
  const ty = template();
  ty.tasks[1].dependsOn = [{ key: 'analyse', type: 'XX' }];
  assert.match(problems(ty), /type de dépendance/i);
});

test('une dépendance circulaire entre tâches est refusée', () => {
  const t = template();
  t.tasks[0].dependsOn = [{ key: 'recette' }];
  assert.match(problems(t), /circulaire/i);
});

test('tâches : durée entière de 1 à 5000 jours, volume limité', () => {
  const t = template();
  t.tasks[0].durationDays = 0;
  assert.match(problems(t), /durée/i);
  const f = template();
  f.tasks[0].durationDays = 2.5;
  assert.match(problems(f), /durée/i);
  const many = template({ tasks: Array.from({ length: MAX_TASKS + 1 }, (_, i) => ({ key: `t${i}`, name: `T${i}`, durationDays: 1 })) });
  assert.match(problems(many), /trop de tâches/i);
});

test('risques : type, cotation dans l’échelle configurée, stratégie compatible', () => {
  const t = template();
  t.risks[0].probability = 9;
  assert.match(problems(t), /probabilité/i);
  const s = template();
  s.risks[0].strategy = 'exploit';
  assert.match(problems(s), /stratégie/i);
  const k = template();
  k.risks[0].kind = 'autre';
  assert.match(problems(k), /type/i);
  const o = template();
  o.risks[0] = { key: 'opp', title: 'Réutilisation', kind: 'opportunity', probability: 2, impact: 2, strategy: 'exploit' };
  assert.deepEqual(validateTemplate(o, { matrix: DEFAULT_GOVERNANCE }), []);
});

test('documents : titre obligatoire', () => {
  const t = template();
  t.documents[0].title = '';
  assert.match(problems(t), /document/i);
});

test('champs par défaut du projet : seuls les champs autorisés', () => {
  assert.match(problems(template({ project: { priority: 'urgentissime' } })), /priorité/i);
  assert.match(problems(template({ project: { status: 'closed' } })), /statut.*modèle|champ non autorisé/i);
});

test('synthèse du contenu', () => {
  assert.deepEqual(summarizeTemplate(template()), { phases: 2, tasks: 3, milestones: 1, risks: 1, documents: 1 });
  assert.deepEqual(summarizeTemplate({ name: 'x' }), { phases: 0, tasks: 0, milestones: 0, risks: 0, documents: 0 });
});

test('plan d’application : ordre de création, modules désactivés ignorés avec avertissement', () => {
  const plan = applicationPlan(template(), { modules: { planning: true, governance: true } });
  assert.deepEqual(
    plan.steps.map((s) => s.kind),
    ['phase', 'phase', 'task', 'task', 'task', 'dependency', 'dependency', 'milestone', 'risk', 'document'],
  );
  assert.deepEqual(plan.warnings, []);
  const noPlanning = applicationPlan(template(), { modules: { planning: false, governance: true } });
  assert.deepEqual(
    noPlanning.steps.map((s) => s.kind),
    ['risk', 'document'],
  );
  assert.match(noPlanning.warnings.join(' '), /planning.*désactivé/i);
  const noGov = applicationPlan(template(), { modules: { planning: true, governance: false } });
  assert.ok(!noGov.steps.some((s) => s.kind === 'risk'));
  assert.match(noGov.warnings.join(' '), /gouvernance.*désactivé/i);
});
