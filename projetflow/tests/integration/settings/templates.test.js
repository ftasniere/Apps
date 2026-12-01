import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsEnv, rejects } from '../../helpers/settings-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';

const input = (extra = {}) => ({
  name: 'Projet logiciel',
  description: 'Cycle classique',
  project: { priority: 'high', objectives: ['Livrer à temps'] },
  phases: [
    { key: 'cadrage', name: 'Cadrage' },
    { key: 'build', name: 'Réalisation' },
  ],
  tasks: [
    { key: 'analyse', name: 'Analyse', phaseKey: 'cadrage', durationDays: 3 },
    { key: 'dev', name: 'Développement', phaseKey: 'build', durationDays: 2, dependsOn: [{ key: 'analyse' }] },
  ],
  milestones: [{ key: 'go', name: 'Mise en production', afterTasks: ['dev'] }],
  risks: [{ key: 'delai', title: 'Dérive du délai', kind: 'risk', probability: 3, impact: 4, strategy: 'mitigate' }],
  documents: [{ key: 'cdc', title: 'Cahier des charges', type: 'spec' }],
  ...extra,
});

test('création d’un modèle de projet : persisté, journalisé, version de configuration conservée', async () => {
  const env = await settingsEnv();
  const tpl = await env.admin_.templates.create(input());
  assert.match(tpl.id, /^tpl_/);
  assert.deepEqual([tpl.active, tpl.version], [true, 1]);
  assert.equal(env.disk('settings.json').projectTemplates[0].name, 'Projet logiciel');
  assert.ok(env.sharedAudit().some((e) => e.action === 'settings.template.create' && e.newValue.name === 'Projet logiciel'));
  assert.equal((await env.admin_.settings.listVersions()).length, 1);
  await assert.rejects(env.admin_.templates.create(input({ tasks: [{ key: 'a', name: 'A', durationDays: 0 }] })), rejects('E_VALIDATION'));
  await assert.rejects(
    env.admin_.templates.create(input({ risks: [{ key: 'r', title: 'R', kind: 'risk', probability: 9, impact: 1 }] })),
    rejects('E_VALIDATION'),
  );
});

test('permissions : Gestionnaire sans droit refusé, avec droit autorisé ; Utilisateur toujours refusé', async () => {
  const env = await settingsEnv();
  await assert.rejects(env.mgr.templates.create(input()), rejects('E_FORBIDDEN'));
  await assert.rejects(env.usr.templates.create(input()), rejects('E_FORBIDDEN'));
  await env.admin_.settings.saveOrg({ ...(await env.admin_.settings.getOrg()), managerRights: { templates: true, valueLists: false } });
  const tpl = await env.mgr.templates.create(input());
  await env.mgr.templates.update(tpl.id, { description: 'Mis à jour par un gestionnaire' });
  await assert.rejects(env.usr.templates.update(tpl.id, { description: 'x' }), rejects('E_FORBIDDEN'));
  assert.equal((await env.usr.templates.list()).length, 1, 'lecture ouverte');
  const updated = (await env.usr.templates.list())[0];
  assert.deepEqual([updated.version, updated.description], [2, 'Mis à jour par un gestionnaire']);
  await env.mgr.templates.archive(tpl.id);
  assert.equal((await env.usr.templates.list()).length, 0);
  assert.equal((await env.usr.templates.list({ includeArchived: true })).length, 1);
  assert.deepEqual(
    env
      .sharedAudit()
      .map((e) => e.action)
      .filter((a) => a.startsWith('settings.template')),
    ['settings.template.create', 'settings.template.update', 'settings.template.archive'],
  );
});

test('prévisualisation : synthèse, plan d’application et avertissements, sans aucune écriture', async () => {
  const env = await settingsEnv();
  const tpl = await env.admin_.templates.create(input());
  const preview = await env.mgr.templates.preview(tpl.id);
  assert.deepEqual(preview.summary, { phases: 2, tasks: 2, milestones: 1, risks: 1, documents: 1 });
  assert.equal(preview.plan.steps.length, 8);
  assert.deepEqual(preview.problems, []);
  assert.equal(env.disk('tasks.json').tasks.length, 0);
  assert.equal(env.disk('risks.json').risks.length, 0);
  await env.admin_.settings.setModule('planning', false);
  const noPlanning = await env.mgr.templates.preview(tpl.id);
  assert.ok(noPlanning.plan.warnings.some((w) => /planning/i.test(w)));
});

test('application d’un modèle à un nouveau projet : projet, phases, tâches, dépendances, jalon, risque, document', async () => {
  const env = await settingsEnv();
  const tpl = await env.admin_.templates.create(input());
  const result = await env.mgr.templates.createProject(
    tpl.id,
    projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31', priority: '', objectives: [] }),
  );
  assert.deepEqual(result.created, { phases: 2, tasks: 2, dependencies: 1, milestones: 1, risks: 1, documents: 1 });
  const project = result.project;
  assert.equal(project.priority, 'high', 'valeurs par défaut du modèle appliquées');
  assert.deepEqual(project.objectives, ['Livrer à temps']);
  const { tasks, milestones } = env.disk('tasks.json');
  const byName = Object.fromEntries(tasks.map((t) => [t.name, t]));
  assert.equal(byName.Analyse.parentId, byName.Cadrage.id);
  assert.equal(byName.Développement.parentId, byName.Réalisation.id);
  assert.deepEqual([byName.Analyse.start, byName.Analyse.end], ['2026-03-02', '2026-03-04']);
  assert.deepEqual(
    [byName.Développement.start, byName.Développement.end],
    ['2026-03-05', '2026-03-06'],
    'la dépendance du modèle replanifie le successeur',
  );
  assert.deepEqual(
    byName.Développement.dependencies.map((d) => d.taskId),
    [byName.Analyse.id],
  );
  assert.equal(milestones[0].dependencies[0].taskId, byName.Développement.id);
  assert.deepEqual([env.disk('risks.json').risks[0].projectId, env.disk('risks.json').risks[0].criticality], [project.id, 12]);
  const [doc] = env.disk('documents.json').documents;
  assert.deepEqual([doc.projectId, doc.title, doc.fromTemplate], [project.id, 'Cahier des charges', tpl.id]);
  const entry = env.sharedAudit().find((e) => e.action === 'settings.template.apply');
  assert.deepEqual([entry.projectId, entry.objectId, entry.newValue.tasks], [project.id, tpl.id, 2]);
});

test('application à un projet existant ; Utilisateur refusé ; projet archivé refusé', async () => {
  const env = await settingsEnv();
  const tpl = await env.admin_.templates.create(input({ phases: [], tasks: [], milestones: [], documents: [] }));
  const { project } = await env.as('manager').service.create(projectInput(env.manager.id));
  await assert.rejects(env.usr.templates.apply(tpl.id, project.id), rejects('E_FORBIDDEN'));
  const result = await env.mgr.templates.apply(tpl.id, project.id);
  assert.equal(result.created.risks, 1);
  await env.as('manager').service.update(project.id, { status: 'closed' });
  await env.as('manager').service.archive(project.id);
  await assert.rejects(env.mgr.templates.apply(tpl.id, project.id), rejects('E_LOCKED'));
});

test('modules désactivés : leurs éléments sont ignorés (avertissement), le reste est appliqué', async () => {
  const env = await settingsEnv();
  const tpl = await env.admin_.templates.create(input());
  await env.admin_.settings.setModule('planning', false);
  const { created, warnings } = await env.mgr.templates
    .createProject(tpl.id, projectInput(env.manager.id))
    .then((r) => ({ created: r.created, warnings: r.warnings }));
  assert.deepEqual([created.tasks, created.risks, created.documents], [0, 1, 1]);
  assert.ok(warnings.some((w) => /planning/i.test(w)));
  assert.equal(env.disk('tasks.json').tasks.length, 0);
});

test('un modèle archivé ne s’applique plus ; modèle inconnu refusé', async () => {
  const env = await settingsEnv();
  const tpl = await env.admin_.templates.create(input());
  await env.admin_.templates.archive(tpl.id);
  await assert.rejects(env.mgr.templates.createProject(tpl.id, projectInput(env.manager.id)), rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.templates.preview('tpl_inconnu'), rejects('E_NOT_FOUND'));
});

test('notification « modèle appliqué » quand la règle est activée', async () => {
  const env = await settingsEnv();
  const tpl = await env.admin_.templates.create(input());
  const rules = (await env.admin_.notifications.listRules()).map((r) => (r.event === 'template.applied' ? { ...r, enabled: true } : r));
  await env.admin_.notifications.saveRules(rules);
  await env.mgr.templates.createProject(tpl.id, projectInput(env.manager.id, { plannedStart: '2026-03-02' }));
  assert.deepEqual(
    (await env.admin_.notifications.listForCurrentUser()).map((n) => n.event),
    ['template.applied'],
  );
});
