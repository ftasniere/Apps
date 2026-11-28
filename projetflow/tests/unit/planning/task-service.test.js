import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planningEnv } from '../../helpers/planning-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';

const code = (c) => (e) => e.code === c;
const mk = (env, name, durationDays, extra = {}) => env.svc.createTask(env.project.id, { name, durationDays, ...extra });
const by = (env, name) => env.names()[name];

test('création d’une tâche : dates calculées, persistées sur OneDrive, journalisées', async () => {
  const env = await planningEnv();
  const { task, status } = await mk(env, 'Cadrer', 3, { priority: 'high' });
  assert.equal(status, 'written');
  assert.match(task.id, /^tsk_[0-9A-Z]{26}$/);
  assert.deepEqual(
    [task.start, task.end, task.status, task.mode, task.createdBy],
    ['2026-03-02', '2026-03-04', 'todo', 'auto', 'usr_MANAGER'],
  );
  assert.deepEqual(
    env.tasksFile().tasks.map((t) => t.name),
    ['Cadrer'],
  );
  assert.ok(env.localActions().includes('task.create'));
  const shared = env.sharedAudit().find((e) => e.action === 'task.create');
  assert.deepEqual([shared.objectType, shared.objectId], ['task', task.id]);
});

test('création invalide : erreurs par champ, aucune écriture, aucun journal', async () => {
  const env = await planningEnv();
  const revision = env.revision();
  const before = env.localActions().length;
  await assert.rejects(
    () => mk(env, '', 0, { assigneeId: 'res_X', constraint: { type: 'snet' } }),
    (e) => e.code === 'E_VALIDATION' && ['name', 'durationDays', 'assigneeId', 'constraint.date'].every((f) => e.details.errors[f]),
  );
  assert.equal(env.revision(), revision);
  assert.equal(env.localActions().length, before);
});

test('modification : durée allongée → les successeurs sont décalés dans UNE écriture', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { task: b } = await mk(env, 'B', 2);
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  assert.deepEqual([by(env, 'B').start, by(env, 'B').end], ['2026-03-05', '2026-03-06']);
  const revision = env.revision();
  await env.svc.updateTask(a.id, { durationDays: 5 });
  assert.equal(env.revision(), revision + 1, 'une seule écriture');
  assert.deepEqual([by(env, 'A').end, by(env, 'B').start, by(env, 'B').end], ['2026-03-06', '2026-03-09', '2026-03-10']);
  const entry = env.memory.list().findLast((e) => e.action === 'task.update');
  assert.equal(entry.oldValue.durationDays, 3);
  assert.equal(entry.newValue.durationDays, 5);
  const recompute = env.memory.list().findLast((e) => e.action === 'schedule.recompute');
  assert.deepEqual(recompute.newValue.ids, [b.id]);
});

test('toutes les dépendances : FS, SS, FF, SF avec décalage', async () => {
  const env = await planningEnv();
  const { task: p } = await mk(env, 'P', 4); // 02 → 05
  const types = [
    ['FS', 'Tfs', '2026-03-06'],
    ['SS', 'Tss', '2026-03-02'],
    ['FF', 'Tff', '2026-03-04'],
    ['SF', 'Tsf', '2026-03-02'],
  ];
  for (const [type, name] of types) {
    const { task } = await mk(env, name, 2);
    await env.svc.addDependency(task.id, { predecessorId: p.id, type });
  }
  assert.deepEqual(
    types.map(([, name]) => by(env, name).start),
    types.map(([, , start]) => start),
  );
  const { task: lagged } = await mk(env, 'Tlag', 1);
  await env.svc.addDependency(lagged.id, { predecessorId: p.id, type: 'FS', lagDays: 2 });
  assert.equal(by(env, 'Tlag').start, '2026-03-10');
});

test('dépendance circulaire : refusée, rien n’est écrit', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 1);
  const { task: b } = await mk(env, 'B', 1);
  const { task: c } = await mk(env, 'C', 1);
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  await env.svc.addDependency(c.id, { predecessorId: b.id });
  const revision = env.revision();
  await assert.rejects(
    () => env.svc.addDependency(a.id, { predecessorId: c.id }),
    (e) => e.code === 'E_VALIDATION' && /Dépendance circulaire : .*A.*B.*C|circulaire/i.test(e.userMessage),
  );
  await assert.rejects(() => env.svc.addDependency(a.id, { predecessorId: a.id }), code('E_VALIDATION'));
  assert.equal(env.revision(), revision);
  assert.deepEqual(by(env, 'A').dependencies, []);
});

test('dépendances invalides : autre projet, tâche inexistante, phase, doublon', async () => {
  const env = await planningEnv();
  const { project: other } = await env
    .as('manager')
    .service.create(projectInput(env.manager.id, { code: 'AUTRE-1', name: 'Autre projet' }));
  const { task: foreign } = await env.svc.createTask(other.id, { name: 'Étrangère', durationDays: 1 });
  const { task: a } = await mk(env, 'A', 1);
  const { task: phase } = await env.svc.createPhase(env.project.id, { name: 'Phase 1' });
  const { task: b } = await mk(env, 'B', 1);
  for (const predecessorId of [foreign.id, 'tsk_INCONNUE', phase.id])
    await assert.rejects(() => env.svc.addDependency(b.id, { predecessorId }), code('E_VALIDATION'));
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  await assert.rejects(() => env.svc.addDependency(b.id, { predecessorId: a.id, type: 'SS' }), code('E_VALIDATION'));
});

test('suppression d’une dépendance : le successeur est replanifié', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { task: b } = await mk(env, 'B', 2);
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  await env.svc.removeDependency(b.id, a.id);
  assert.deepEqual([by(env, 'B').start, by(env, 'B').dependencies], ['2026-03-02', []]);
});

test('déplacement direct (Gantt) : tâche en mode manuel, successeurs suivis, une seule écriture', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { task: b } = await mk(env, 'B', 2);
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  const revision = env.revision();
  await env.svc.moveTask(a.id, { start: '2026-03-07' }); // un samedi → lundi suivant
  assert.equal(env.revision(), revision + 1);
  assert.deepEqual([by(env, 'A').mode, by(env, 'A').start, by(env, 'A').end], ['manual', '2026-03-09', '2026-03-11']);
  assert.deepEqual([by(env, 'B').start, by(env, 'B').end], ['2026-03-12', '2026-03-13']);
});

test('redimensionnement direct : nouvelle fin → nouvelle durée en jours ouvrés', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  await env.svc.resizeTask(a.id, { end: '2026-03-09' });
  assert.deepEqual([by(env, 'A').durationDays, by(env, 'A').end], [6, '2026-03-09']);
  await assert.rejects(() => env.svc.resizeTask(a.id, { end: '2026-02-20' }), code('E_VALIDATION'));
});

test('phases : dates et avancement cumulés ; suppression d’une phase détache ses tâches', async () => {
  const env = await planningEnv();
  const { task: phase } = await env.svc.createPhase(env.project.id, { name: 'Conception' });
  const { task: a } = await mk(env, 'A', 3, { parentId: phase.id, progress: 100 });
  const { task: b } = await mk(env, 'B', 2, { parentId: phase.id });
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  assert.deepEqual(
    [by(env, 'Conception').start, by(env, 'Conception').end, by(env, 'Conception').progress],
    ['2026-03-02', '2026-03-06', 60],
  );
  await env.svc.deleteTask(phase.id);
  assert.equal(by(env, 'A').parentId, undefined);
  assert.ok(by(env, 'Conception').deletedAt);
});

test('jalons : date manuelle, date calculée depuis une tâche, déplacement', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { milestone: fixed } = await env.svc.createMilestone(env.project.id, { name: 'Comité', date: '2026-03-20' });
  const { milestone: derived } = await env.svc.createMilestone(env.project.id, { name: 'Livraison A', dependencies: [{ taskId: a.id }] });
  assert.deepEqual([fixed.mode, fixed.date, derived.mode, derived.date], ['manual', '2026-03-20', 'auto', '2026-03-04']);
  await env.svc.updateTask(a.id, { durationDays: 5 });
  assert.equal(env.tasksFile().milestones.find((m) => m.id === derived.id).date, '2026-03-06');
  await env.svc.moveMilestone(fixed.id, { date: '2026-03-25' });
  assert.equal(env.tasksFile().milestones.find((m) => m.id === fixed.id).date, '2026-03-25');
  await assert.rejects(() => env.svc.createMilestone(env.project.id, { name: '', mode: 'manual' }), code('E_VALIDATION'));
  assert.ok(env.localActions().includes('milestone.create') && env.localActions().includes('milestone.update'));
});

test('suppression logique : détache les dépendances des successeurs, journalise le motif', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { task: b } = await mk(env, 'B', 2);
  const { milestone } = await env.svc.createMilestone(env.project.id, { name: 'M', dependencies: [{ taskId: a.id }] });
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  await env.svc.deleteTask(a.id, { reason: 'Hors périmètre' });
  assert.ok(by(env, 'A').deletedAt);
  assert.equal(by(env, 'A').deletionReason, 'Hors périmètre');
  assert.deepEqual([by(env, 'B').dependencies, by(env, 'B').start], [[], '2026-03-02']);
  assert.deepEqual(env.tasksFile().milestones.find((x) => x.id === milestone.id).dependencies, []);
  const entry = env.memory.list().findLast((e) => e.action === 'task.delete');
  assert.equal(entry.reason, 'Hors périmètre');
  assert.deepEqual(entry.newValue.detached.sort(), [b.id, milestone.id].sort());
  await assert.rejects(() => env.svc.updateTask(a.id, { name: 'X' }), code('E_NOT_FOUND'));
});

test('duplication : copie remise à zéro avec ses prédécesseurs', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { task: b } = await mk(env, 'B', 2, { assigneeId: env.manager.id, labels: ['api'], progress: 50, status: 'in_progress' });
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  const { task: copy } = await env.svc.duplicateTask(b.id);
  assert.equal(copy.name, 'B (copie)');
  assert.deepEqual(
    [copy.progress, copy.status, copy.assigneeId, copy.labels, copy.dependencies.map((d) => d.taskId)],
    [0, 'todo', env.manager.id, ['api'], [a.id]],
  );
  assert.deepEqual([copy.start, copy.end], ['2026-03-05', '2026-03-06']);
  assert.ok(env.localActions().includes('task.duplicate'));
  const { task: phase } = await env.svc.createPhase(env.project.id, { name: 'Ph' });
  await assert.rejects(() => env.svc.duplicateTask(phase.id), code('E_VALIDATION'));
});

test('droits : l’Utilisateur consulte seulement ; le Gestionnaire pilote ; projet réservé invisible', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const user = env.planning('user').service;
  assert.equal((await user.load(env.project.id)).tasks.length, 1);
  assert.equal((await user.load(env.project.id)).editable, false);
  for (const attempt of [
    () => user.createTask(env.project.id, { name: 'X', durationDays: 1 }),
    () => user.updateTask(a.id, { name: 'X' }),
    () => user.deleteTask(a.id),
    () => user.moveTask(a.id, { start: '2026-03-09' }),
    () => user.moveCard(a.id, 'done'),
    () => user.setBaseline(env.project.id, { name: 'B' }),
    () => user.createMilestone(env.project.id, { name: 'M', date: '2026-03-20' }),
    () => user.recompute(env.project.id),
  ]) {
    await assert.rejects(attempt, code('E_FORBIDDEN'));
  }
  const { project: hidden } = await env
    .as('manager')
    .service.create(projectInput(env.manager.id, { code: 'RES-1', name: 'Réservé', visibility: 'managers' }));
  await assert.rejects(() => user.load(hidden.id), code('E_NOT_FOUND'));
  assert.equal((await env.planning('manager').service.load(hidden.id)).editable, true);
});

test('projet archivé : planning en lecture seule', async () => {
  const env = await planningEnv();
  await mk(env, 'A', 1);
  await env.as('manager').service.update(env.project.id, { status: 'closed', actualEnd: '2026-03-10' });
  await env.as('manager').service.archive(env.project.id);
  await assert.rejects(() => mk(env, 'B', 1), code('E_LOCKED'));
  assert.equal((await env.svc.load(env.project.id)).editable, false);
});

test('Kanban : déplacement vers « Terminé », colonne inconnue refusée, limite WIP signalée', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 2);
  const moved = await env.svc.moveCard(a.id, 'in_progress');
  assert.deepEqual([moved.task.status, moved.task.actualStart], ['in_progress', '2026-03-02']);
  const done = await env.svc.moveCard(a.id, 'done');
  assert.deepEqual([done.task.progress, done.task.actualEnd], [100, '2026-03-02']);
  await assert.rejects(() => env.svc.moveCard(a.id, 'nimporte'), code('E_VALIDATION'));
  assert.equal((await env.svc.moveCard(a.id, 'done')).status, 'unchanged');
  const updates = env.memory.list().filter((e) => e.action === 'task.update');
  assert.deepEqual(updates.at(-1).newValue.status, 'done');
  await env.settings.saveWorkflow([
    { code: 'todo', label: 'À faire', category: 'todo' },
    { code: 'in_progress', label: 'En cours', category: 'active', wipLimit: 1 },
    { code: 'done', label: 'Terminé', category: 'done' },
  ]);
  const { task: b } = await mk(env, 'B', 1);
  const { task: c } = await mk(env, 'C', 1);
  await env.svc.moveCard(b.id, 'in_progress');
  assert.equal((await env.svc.moveCard(c.id, 'in_progress')).wipExceeded, true);
});

test('baseline : instantané, comparaison après décalage, au plus 3 baselines actives', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { task: b } = await mk(env, 'B', 2);
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  await env.svc.setBaseline(env.project.id, { name: 'Initiale' });
  await env.svc.updateTask(a.id, { durationDays: 5 });
  const cmp = await env.svc.compareBaseline(env.project.id);
  assert.equal(cmp.baseline.name, 'Initiale');
  assert.deepEqual([cmp.rows.find((r) => r.id === b.id).endVariance, cmp.summary.finishVariance, cmp.summary.lateCount], [2, 2, 2]);
  for (const name of ['B2', 'B3', 'B4']) {
    env.clock.advance(1000);
    await env.svc.setBaseline(env.project.id, { name });
  }
  const data = await env.svc.load(env.project.id);
  assert.deepEqual(
    data.baselines.map((x) => x.name),
    ['B4', 'B3', 'B2'],
  );
  assert.ok(
    env.tasksFile().baselines.some((x) => x.name === 'Initiale' && x.deletedAt),
    'ancienne baseline conservée (suppression logique)',
  );
  await assert.rejects(() => env.svc.setBaseline(env.project.id, { name: '' }), code('E_VALIDATION'));
  assert.ok(env.localActions().includes('baseline.create'));
});

test('planning analysé : chemin critique, marges, retards', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  const { task: b } = await mk(env, 'B', 2);
  const { task: c } = await mk(env, 'C', 4);
  const { task: d } = await mk(env, 'D', 2);
  await env.svc.addDependency(b.id, { predecessorId: a.id });
  await env.svc.addDependency(c.id, { predecessorId: a.id });
  await env.svc.addDependency(d.id, { predecessorId: b.id });
  await env.svc.addDependency(d.id, { predecessorId: c.id });
  const { analysis, issues } = await env.svc.load(env.project.id);
  assert.deepEqual(analysis.criticalIds, [a.id, c.id, d.id]);
  assert.equal(analysis.items[b.id].totalFloat, 2);
  assert.deepEqual([analysis.finish, analysis.durationDays], ['2026-03-12', 9]);
  assert.deepEqual(issues, []);
  env.clock.advance(20 * 86_400_000); // « aujourd'hui » : 22 mars
  const late = (await env.svc.load(env.project.id)).issues;
  assert.deepEqual(
    late.map((i) => i.code),
    ['late', 'late', 'late', 'late'],
  );
});

test('jours fériés : le planning recalculé les évite', async () => {
  const env = await planningEnv();
  const { task: a } = await mk(env, 'A', 3);
  await env.settings.addHoliday({ date: '2026-03-04', label: 'Jour férié (test)' });
  await env.svc.recompute(env.project.id);
  assert.equal(by(env, 'A').end, '2026-03-05');
  assert.ok(env.localActions().includes('holiday.create'));
  await assert.rejects(() => env.planning('manager').settings.addHoliday({ date: '2026-03-05', label: 'X' }), code('E_FORBIDDEN'));
  await assert.rejects(() => env.settings.addHoliday({ date: '2026-03-04', label: 'Doublon' }), code('E_VALIDATION'));
  assert.equal(a.id, by(env, 'A').id);
});

test('workflow : réservé à l’Administrateur, refusé si un statut utilisé disparaît', async () => {
  const env = await planningEnv();
  await mk(env, 'A', 1, { status: 'review' });
  const custom = [
    { code: 'todo', label: 'À faire', category: 'todo' },
    { code: 'done', label: 'Terminé', category: 'done' },
  ];
  await assert.rejects(() => env.planning('manager').settings.saveWorkflow(custom), code('E_FORBIDDEN'));
  await assert.rejects(
    () => env.settings.saveWorkflow(custom),
    (e) => e.code === 'E_VALIDATION' && /encore utilisé/.test(e.userMessage),
  );
  await env.svc.updateTask(by(env, 'A').id, { status: 'todo' });
  assert.equal((await env.settings.saveWorkflow(custom)).length, 2);
  assert.deepEqual(
    (await env.settings.getWorkflow()).map((s) => s.code),
    ['todo', 'done'],
  );
  assert.ok(env.localActions().includes('workflow.update'));
});

test('hors ligne : l’écriture est mise en file et visible localement, appliquée à la reprise', async () => {
  const env = await planningEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  const { status, task } = await mk(env, 'Hors ligne', 2);
  assert.equal(status, 'queued');
  assert.equal(env.tasksFile().tasks.length, 0);
  assert.equal((await env.svc.load(env.project.id)).tasks.length, 1);
  env.mockFs.setPermission(env.root, 'granted');
  await env.engine.flush();
  assert.equal(env.tasksFile().tasks[0].id, task.id);
});

test('volume : 300 tâches chargées et analysées, un déplacement recalculé, en moins d’une seconde chacun', async () => {
  const env = await planningEnv();
  const tasks = Array.from({ length: 300 }, (_, i) => ({
    id: `tsk_${String(i).padStart(26, '0')}`,
    projectId: env.project.id,
    name: `Tâche ${i}`,
    kind: 'task',
    mode: 'auto',
    durationDays: 1 + (i % 5),
    status: 'todo',
    priority: 'medium',
    progress: 0,
    order: i + 1,
    dependencies: i ? [{ taskId: `tsk_${String(i - 1).padStart(26, '0')}`, type: 'FS', lagDays: 0 }] : [],
  }));
  await env.seedTasks(tasks);
  let started = performance.now();
  const data = await env.svc.load(env.project.id);
  assert.equal(data.tasks.length, 300);
  assert.equal(data.analysis.criticalIds.length, 300);
  assert.ok(performance.now() - started < 1000, 'chargement');
  started = performance.now();
  await env.svc.recompute(env.project.id);
  await env.svc.moveTask(tasks[0].id, { start: '2026-03-16' });
  assert.ok(performance.now() - started < 2000, 'recalcul + déplacement');
  assert.equal(env.names()['Tâche 299'].end > '2026-03-16', true);
});
