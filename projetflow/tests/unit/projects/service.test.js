import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededEnv } from '../../helpers/projects.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { createEmptyEnvelope, sealEnvelope } from '../../../src/data/envelope.js';

const code = (c) => (e) => e.code === c;
const create = (env, overrides, role = 'manager') => env.as(role).service.create(projectInput(env.manager.id, overrides));

test('création d’un projet valide : persisté sur OneDrive, identifiant stable, journalisé', async () => {
  const env = await seededEnv();
  const { project, status } = await create(env, { sponsorId: env.sponsor.id });
  assert.equal(status, 'written');
  assert.match(project.id, /^prj_[0-9A-Z]{26}$/);
  assert.equal(project.createdBy, 'usr_MANAGER');
  const onDisk = env.disk('projects.json').projects;
  assert.deepEqual(
    onDisk.map((p) => p.code),
    ['PRJ-2026-001'],
  );
  assert.equal(onDisk[0].visibility, 'all');
  assert.ok(env.localActions().includes('project.create'));
  const shared = env.sharedAudit().find((e) => e.action === 'project.create');
  assert.deepEqual([shared.objectType, shared.objectId, shared.actorId], ['project', project.id, 'usr_MANAGER']);
});

test('rejet d’un projet invalide : erreurs par champ, rien d’écrit, rien de journalisé', async () => {
  const env = await seededEnv();
  const before = env.localActions().length;
  await assert.rejects(
    () =>
      env.as('manager').service.create({
        name: '',
        status: 'inconnu',
        priority: 'high',
        managerId: 'res_X',
        plannedStart: '2026-05-01',
        plannedEnd: '2026-04-01',
      }),
    (e) => e.code === 'E_VALIDATION' && ['name', 'code', 'status', 'managerId', 'plannedEnd'].every((f) => e.details.errors[f]),
  );
  assert.equal(env.disk('projects.json').projects.length, 0);
  assert.equal(env.localActions().length, before);
});

test('le code est unique, y compris face à une écriture récente d’un autre poste', async () => {
  const env = await seededEnv();
  await create(env, { code: 'PRJ-2026-001' });
  await assert.rejects(
    () => create(env, { code: 'prj-2026-001', name: 'Autre' }),
    (e) => e.code === 'E_VALIDATION' && /déjà utilisé/.test(e.details.errors.code),
  );
  // un autre poste ajoute un projet directement dans le fichier
  const file = env.disk('projects.json');
  const other = await sealEnvelope(
    {
      ...file,
      projects: [
        ...file.projects,
        { id: 'prj_EXTERNE', code: 'EXT-1', name: 'Externe', status: 'idea', priority: 'low', managerId: env.manager.id },
      ],
    },
    { now: env.now(), updatedBy: 'usr_AUTRE' },
  );
  env.mockFs.setFile(env.root, 'projects.json', JSON.stringify(other));
  await assert.rejects(
    () => create(env, { code: 'EXT-1', name: 'Doublon' }),
    (e) => e.code === 'E_VALIDATION',
  );
});

test('modification : persistée, journal des seuls champs modifiés', async () => {
  const env = await seededEnv();
  const { project } = await create(env);
  const { project: updated } = await env.as('manager').service.update(project.id, {
    name: 'Portail 2',
    progress: 55,
    budget: { ...project.budget, spent: { amountMinor: 4_500_000, currency: 'EUR' } },
  });
  assert.equal(updated.updatedBy, 'usr_MANAGER');
  assert.equal(env.disk('projects.json').projects[0].name, 'Portail 2');
  const entry = env.memory.list().findLast((e) => e.action === 'project.update');
  assert.deepEqual(Object.keys(entry.newValue).sort(), ['budget', 'name', 'progress']);
  assert.equal(entry.oldValue.name, 'Refonte du portail interne');
  assert.equal(entry.oldValue.progress, 40);
  assert.ok(env.sharedAudit().some((e) => e.action === 'project.update' && e.objectId === project.id));
});

test('modification sans changement : aucune entrée de journal', async () => {
  const env = await seededEnv();
  const { project } = await create(env);
  const before = env.localActions().filter((a) => a === 'project.update').length;
  await env.as('manager').service.update(project.id, { name: project.name });
  assert.equal(env.localActions().filter((a) => a === 'project.update').length, before);
});

test('modification invalide refusée ; passage direct au statut « Archivé » interdit', async () => {
  const env = await seededEnv();
  const { project } = await create(env);
  await assert.rejects(
    () => env.as('manager').service.update(project.id, { progress: 150 }),
    (e) => e.code === 'E_VALIDATION' && Boolean(e.details.errors.progress),
  );
  await assert.rejects(
    () => env.as('manager').service.update(project.id, { status: 'archived' }),
    (e) => /Archiver/.test(e.details.errors.status) === true,
  );
  assert.equal(env.disk('projects.json').projects[0].progress, 40);
});

test('duplication : nouveau code, statut « Idée », sans dates ni dépenses, cadrage conservé', async () => {
  const env = await seededEnv();
  const { project } = await create(env, {
    sponsorId: env.sponsor.id,
    objectives: ['Objectif A'],
    scope: 'Périmètre',
    deliverables: [{ id: 'dlv_1', name: 'Dossier', dueDate: '2026-05-01' }],
    acceptanceCriteria: [{ id: 'acc_1', text: 'Recette OK' }],
    actualStart: '2026-01-10',
  });
  const { project: copy } = await env.as('manager').service.duplicate(project.id);
  assert.notEqual(copy.id, project.id);
  assert.equal(copy.code, 'PRJ-2026-002');
  assert.equal(copy.name, 'Refonte du portail interne (copie)');
  assert.deepEqual([copy.status, copy.progress, copy.duplicatedFrom], ['idea', 0, project.id]);
  assert.equal(copy.plannedStart, undefined);
  assert.equal(copy.actualStart, undefined);
  assert.deepEqual([copy.budget.planned.amountMinor, copy.budget.committed.amountMinor, copy.budget.spent.amountMinor], [10_000_000, 0, 0]);
  assert.deepEqual(copy.objectives, ['Objectif A']);
  assert.equal(copy.scope, 'Périmètre');
  assert.equal(copy.deliverables[0].name, 'Dossier');
  assert.notEqual(copy.deliverables[0].id, 'dlv_1');
  assert.equal(copy.deliverables[0].dueDate, undefined);
  assert.equal(env.disk('projects.json').projects.length, 2);
  assert.ok(env.localActions().includes('project.duplicate'));
});

test('archivage : seulement un projet clôturé ou annulé ; ensuite en lecture seule et masqué', async () => {
  const env = await seededEnv();
  const { project } = await create(env);
  await assert.rejects(
    () => env.as('manager').service.archive(project.id),
    (e) => e.code === 'E_VALIDATION' && /clôturé ou annulé/.test(e.details.errors.status),
  );
  await env.as('manager').service.update(project.id, { status: 'closed', actualEnd: '2026-03-01' });
  const { project: archived } = await env.as('manager').service.archive(project.id);
  assert.equal(archived.status, 'archived');
  assert.ok(archived.archivedAt);
  await assert.rejects(() => env.as('manager').service.update(project.id, { name: 'X' }), code('E_LOCKED'));
  assert.equal((await env.as('manager').service.list()).total, 0);
  assert.equal((await env.as('manager').service.list({ includeArchived: true })).total, 1);
  const entry = env.memory.list().find((e) => e.action === 'project.archive');
  assert.deepEqual([entry.oldValue.status, entry.newValue.status], ['closed', 'archived']);
});

test('suppression logique : réservée à l’Administrateur, donnée conservée, historique conservé', async () => {
  const env = await seededEnv();
  const { project } = await create(env);
  await assert.rejects(() => env.as('manager').service.remove(project.id), code('E_FORBIDDEN'));
  await env.as('admin').service.remove(project.id, { reason: 'Créé par erreur' });
  const stored = env.disk('projects.json').projects[0];
  assert.ok(stored.deletedAt && stored.deletedBy === 'usr_ADMIN');
  assert.equal(stored.deletionReason, 'Créé par erreur');
  assert.equal((await env.as('admin').service.list({ includeArchived: true })).total, 0);
  await assert.rejects(() => env.as('admin').service.get(project.id), code('E_NOT_FOUND'));
  const entry = env.memory.list().find((e) => e.action === 'project.delete');
  assert.equal(entry.reason, 'Créé par erreur');
  assert.ok(env.sharedAudit().some((e) => e.action === 'project.delete'));
});

test('permissions : l’Utilisateur consulte seulement ; le Gestionnaire crée, modifie, archive', async () => {
  const env = await seededEnv();
  const { project } = await create(env, { status: 'closed' });
  const user = env.as('user').service;
  assert.equal((await user.list()).total, 1);
  assert.equal((await user.get(project.id)).code, 'PRJ-2026-001');
  for (const attempt of [
    () => user.create(projectInput(env.manager.id)),
    () => user.update(project.id, { name: 'X' }),
    () => user.duplicate(project.id),
    () => user.archive(project.id),
    () => user.remove(project.id),
    () => user.createResource({ displayName: 'X' }),
    () => user.history(project.id),
  ]) {
    await assert.rejects(attempt, code('E_FORBIDDEN'));
  }
  assert.equal((await env.as('manager').service.archive(project.id)).project.status, 'archived');
});

test('autorisation par projet : un projet « gestionnaires » est invisible pour l’Utilisateur', async () => {
  const env = await seededEnv();
  const { project: open } = await create(env, { code: 'OUV-1', name: 'Ouvert' });
  const { project: hidden } = await create(env, { code: 'RES-1', name: 'Réservé', visibility: 'managers' });
  const user = env.as('user').service;
  assert.deepEqual(
    (await user.list()).items.map((p) => p.id),
    [open.id],
  );
  await assert.rejects(() => user.get(hidden.id), code('E_NOT_FOUND'));
  assert.equal((await env.as('manager').service.list()).total, 2);
  assert.equal((await user.exportAs('json')).count, 1);
  assert.equal((await user.kpis()).total, 1);
});

test('liste : filtres, recherche, tri et chargement progressif', async () => {
  const env = await seededEnv();
  const names = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Écho'];
  for (const [i, name] of names.entries())
    await create(env, {
      code: `PRJ-2026-00${i + 1}`,
      name: `Projet ${name}`,
      priority: i % 2 ? 'low' : 'high',
      status: i === 4 ? 'closed' : 'in_progress',
    });
  const svc = env.as('user').service;
  assert.equal((await svc.list({ priorities: ['low'] })).total, 2);
  assert.equal((await svc.list({ statuses: ['closed'] })).items[0].name, 'Projet Écho');
  assert.equal((await svc.list({ text: 'echo' })).total, 1);
  assert.equal((await svc.list({ text: 'prj-2026-003' })).items[0].name, 'Projet Charlie');
  assert.deepEqual((await svc.list({}, { sort: { key: 'name', direction: 'desc' } })).items.map((p) => p.name)[0], 'Projet Écho');
  const page = await svc.list({}, { size: 2, page: 1 });
  assert.deepEqual([page.items.length, page.total, page.remaining, page.hasMore], [2, 5, 3, true]);
  assert.equal((await svc.list({}, { size: 2, page: 3 })).hasMore, false);
  assert.equal((await svc.list({ managerId: env.manager.id })).resources[env.manager.id], 'Alex Exemple');
});

test('indicateurs : calculés sur les projets visibles, risques et décisions lus dans leurs fichiers', async () => {
  const env = await seededEnv();
  const svc = env.as('manager').service;
  await create(env, { code: 'A-1', name: 'A', status: 'in_progress', plannedEnd: '2026-02-01', progress: 20 });
  await create(env, { code: 'B-1', name: 'B', status: 'at_risk', progress: 60 });
  const risks = await sealEnvelope(
    {
      ...createEmptyEnvelope('risks'),
      risks: [{ id: 'rsk_1', projectId: env.disk('projects.json').projects[0].id, criticality: 20, status: 'open' }],
    },
    { now: env.now(), updatedBy: 'x' },
  );
  env.mockFs.setFile(env.root, 'risks.json', JSON.stringify(risks));
  const k = await svc.kpis();
  assert.deepEqual([k.total, k.late, k.atRisk, k.averageProgress, k.criticalRisks, k.pendingDecisions], [2, 1, 1, 40, 1, 0]);
  assert.equal(k.budget.EUR.planned, 20_000_000);
});

test('export JSON et CSV : contenu filtré, journalisé', async () => {
  const env = await seededEnv();
  await create(env, { code: 'A-1', name: 'Alpha', priority: 'high' });
  await create(env, { code: 'B-1', name: 'Bravo', priority: 'low' });
  const svc = env.as('manager').service;
  const json = await svc.exportAs('json', { priorities: ['high'] });
  assert.equal(json.mime, 'application/json;charset=utf-8');
  assert.match(json.filename, /^projets-2026-03-02\.json$/);
  assert.deepEqual(
    JSON.parse(json.text).projects.map((p) => p.code),
    ['A-1'],
  );
  const csv = await svc.exportAs('csv');
  assert.equal(csv.count, 2);
  assert.ok(csv.text.includes('Alpha') && csv.text.includes('Alex Exemple'));
  assert.deepEqual(
    env.memory
      .list()
      .filter((e) => e.action === 'project.export')
      .map((e) => e.newValue),
    [
      { format: 'json', count: 1 },
      { format: 'csv', count: 2 },
    ],
  );
  await assert.rejects(() => svc.exportAs('xml'), code('E_VALIDATION'));
});

test('historique : lu dans le journal partagé (audit.json), y compris les entrées d’autres postes', async () => {
  const env = await seededEnv();
  const { project } = await create(env);
  await env.as('manager').service.update(project.id, { progress: 70 });
  const audit = env.disk('audit.json');
  const foreign = await sealEnvelope(
    {
      ...audit,
      entries: [
        ...audit.entries,
        {
          id: 'aud_ZZZ',
          at: '2026-03-02T12:00:00.000Z',
          actorId: 'usr_AUTRE',
          action: 'project.update',
          objectType: 'project',
          objectId: project.id,
          newValue: { progress: 80 },
        },
      ],
    },
    { now: env.now(), updatedBy: 'usr_AUTRE' },
  );
  env.mockFs.setFile(env.root, 'audit.json', JSON.stringify(foreign));
  const history = await env.as('manager').service.history(project.id);
  assert.equal(history[0].id, 'aud_ZZZ', 'plus récent en premier');
  assert.deepEqual(history.map((h) => h.action).sort(), ['project.create', 'project.update', 'project.update']);
});

test('ressources : création par un Gestionnaire, validation, journal', async () => {
  const env = await seededEnv();
  const svc = env.as('manager').service;
  const { resource } = await svc.createResource({ displayName: '  Robin Test  ', title: 'Analyste' });
  assert.equal(resource.displayName, 'Robin Test');
  assert.match(resource.id, /^res_/);
  await assert.rejects(() => svc.createResource({ displayName: '' }), code('E_VALIDATION'));
  assert.ok(env.localActions().includes('resource.create'));
  assert.deepEqual(
    (await svc.listResources()).map((r) => r.displayName),
    ['Alex Exemple', 'Robin Test', 'Sam Exemple'],
  );
});

test('hors ligne : création mise en file, visible localement, écrite à la reprise (journal compris)', async () => {
  const env = await seededEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  const { status, project } = await create(env);
  assert.equal(status, 'queued');
  assert.equal((await env.as('manager').service.list()).total, 1);
  assert.equal(env.disk('projects.json').projects.length, 0);
  env.mockFs.setPermission(env.root, 'granted');
  await env.engine.flush();
  assert.equal(env.disk('projects.json').projects[0].id, project.id);
  assert.ok(env.sharedAudit().some((e) => e.action === 'project.create' && e.objectId === project.id));
});

test('éléments liés (tâches, risques, documents, décisions) : lecture seule par projet', async () => {
  const env = await seededEnv();
  const { project } = await create(env);
  const tasks = await sealEnvelope(
    {
      ...createEmptyEnvelope('tasks'),
      tasks: [
        { id: 'tsk_1', projectId: project.id, name: 'T1' },
        { id: 'tsk_2', projectId: 'autre', name: 'T2' },
      ],
    },
    { now: env.now(), updatedBy: 'x' },
  );
  env.mockFs.setFile(env.root, 'tasks.json', JSON.stringify(tasks));
  const related = await env.as('user').service.related(project.id);
  assert.deepEqual(
    related.tasks.map((t) => t.id),
    ['tsk_1'],
  );
  assert.deepEqual([related.risks, related.documents, related.decisions, related.milestones], [[], [], [], []]);
});
