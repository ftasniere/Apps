import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, dialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope, sealEnvelope, createEmptyEnvelope } from '../../../src/data/envelope.js';

const page = (env) => env.root.querySelector('main');
const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const view = (env) => page(env).querySelector('[data-role="planning-view"]');
const key = (el, k, init = {}) =>
  el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));

async function planningEnv(options = {}) {
  const env = await adminWithData(options);
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const planning = env.app.planning.service;
  return { ...env, project, planning };
}
async function open(env, vue = 'gantt') {
  env.app.router.navigate(`/projets/${env.project.id}/planning/${vue}`);
  await until(() => view(env)?.dataset.view === vue, { label: `vue ${vue}` });
}
const seedChain = async (env) => {
  const { task: a } = await env.planning.createTask(env.project.id, {
    name: 'Analyse',
    durationDays: 3,
    assigneeId: env.manager.id,
    priority: 'high',
  });
  const { task: b } = await env.planning.createTask(env.project.id, { name: 'Conception', durationDays: 2 });
  await env.planning.addDependency(b.id, { predecessorId: a.id });
  await env.planning.createMilestone(env.project.id, { name: 'Revue', dependencies: [{ taskId: b.id }] });
  return { a, b };
};

test('un Gestionnaire crée une tâche depuis le tableau : persistée sur OneDrive et journalisée', async () => {
  const env = await planningEnv();
  await switchRole(env, 'manager');
  await open(env, 'tableau');
  (await until(() => page(env).querySelector('[data-action="new-task"]'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="name"]'), 'Rédiger le cahier des charges');
  typeInto(dlg.querySelector('[name="durationDays"]'), '4');
  dlg.querySelector('form').requestSubmit();
  await until(() => !dialog() && /cahier des charges/.test(view(env).textContent));
  const [task] = disk(env, 'tasks.json').tasks;
  assert.deepEqual(
    [task.name, task.durationDays, task.start, task.end, task.mode],
    ['Rédiger le cahier des charges', 4, '2026-03-02', '2026-03-05', 'auto'],
  );
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'task.create' && e.objectId === task.id));
  env.app.stop();
});

test('formulaire de tâche invalide : message clair dans la fenêtre, rien d’écrit', async () => {
  const env = await planningEnv();
  await open(env, 'tableau');
  (await until(() => page(env).querySelector('[data-action="new-task"]'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="name"]'), '');
  typeInto(dlg.querySelector('[name="durationDays"]'), '0');
  dlg.querySelector('form').requestSubmit();
  await until(() => dlg.querySelector('[role="alert"]:not([hidden])'));
  assert.match(dlg.querySelector('[role="alert"]').textContent, /nom est obligatoire/i);
  assert.match(dlg.querySelector('[role="alert"]').textContent, /durée/i);
  assert.equal(disk(env, 'tasks.json').tasks.length, 0);
  env.app.stop();
});

test('dépendances par le formulaire : le successeur est replanifié ; un prédécesseur créant un cycle n’est pas proposé', async () => {
  const env = await planningEnv();
  const { a, b } = await seedChain(env);
  await open(env, 'tableau');
  const editButton = (name) =>
    [...page(env).querySelectorAll('[data-action="edit-task"]')].find((b2) => b2.getAttribute('aria-label') === `Modifier ${name}`);
  (await until(() => editButton('Analyse'))).click();
  const dlg = await until(dialog);
  dlg.querySelector('[data-action="add-dependency"]').click();
  const options = [...dlg.querySelector('[name="dep.pred.0"]').options].map((o) => o.textContent);
  assert.ok(!options.some((o) => /Conception/.test(o)), 'Conception dépend de Analyse : la proposer créerait un cycle');
  assert.ok(options.some((o) => /Jalon : Revue/.test(o)) === false, 'le jalon dépend aussi de Analyse (via Conception)');
  dlg.querySelector('button[aria-label="Retirer cette dépendance"]').click();
  typeInto(dlg.querySelector('[name="durationDays"]'), '5');
  dlg.querySelector('form').requestSubmit();
  await until(() => !dialog());
  const byId = Object.fromEntries(disk(env, 'tasks.json').tasks.map((t) => [t.id, t]));
  assert.deepEqual([byId[a.id].end, byId[b.id].start, byId[b.id].end], ['2026-03-06', '2026-03-09', '2026-03-10']);
  env.app.stop();
});

test('Gantt : tâches, jalon en losange, dépendances, avancement et chemin critique ; alternative accessible', async () => {
  const env = await planningEnv();
  await seedChain(env);
  await open(env, 'gantt');
  const chart = await until(() => page(env).querySelector('.gantt'));
  assert.equal(chart.querySelectorAll('.gantt-bar').length, 3);
  assert.equal(chart.querySelectorAll('polygon.gantt-diamond').length, 1);
  assert.equal(chart.querySelectorAll('path.gantt-dep').length, 2);
  assert.equal(chart.querySelectorAll('.gantt-bar--critical').length, 3, 'toute la chaîne est critique');
  assert.match(chart.querySelector('.gantt-bar[data-critical="true"]').getAttribute('aria-label'), /Chemin critique/);
  assert.ok(chart.querySelector('.gantt__cp'), 'mention textuelle « CP » (pas la couleur seule)');
  page(env).querySelector('[data-role="scale"]').value = 'day';
  page(env)
    .querySelector('[data-role="scale"]')
    .dispatchEvent(new window.Event('change', { bubbles: true }));
  const width = Number(chart.querySelector('.gantt__body').getAttribute('width'));
  page(env).querySelector('[data-action="zoom-in"]').click();
  assert.equal(Number(chart.querySelector('.gantt__body').getAttribute('width')), width * 2);
  assert.equal(page(env).querySelector('[data-role="zoom-level"]').textContent, '×2');
  env.app.stop();
});

test('Gantt : édition directe au clavier — la tâche passe en manuel et ses successeurs suivent', async () => {
  const env = await planningEnv();
  const { a, b } = await seedChain(env);
  await open(env, 'gantt');
  const bar = await until(() => page(env).querySelector(`.gantt-bar[data-id="${a.id}"]`));
  key(bar, 'ArrowRight');
  key(bar, 'ArrowRight');
  key(bar, 'Enter');
  await until(() => disk(env, 'tasks.json').tasks.find((t) => t.id === a.id)?.mode === 'manual');
  const byId = Object.fromEntries(disk(env, 'tasks.json').tasks.map((t) => [t.id, t]));
  assert.deepEqual([byId[a.id].start, byId[a.id].end, byId[b.id].start], ['2026-03-04', '2026-03-06', '2026-03-09']);
  await until(() => page(env).querySelector(`.gantt-bar[data-id="${a.id}"]`)?.getAttribute('aria-label').includes('4 mars 2026'));
  env.app.stop();
});

test('Gantt en lecture seule pour l’Utilisateur : aucune poignée, aucun bouton d’édition', async () => {
  const env = await planningEnv();
  await seedChain(env);
  await switchRole(env, 'user');
  await open(env, 'gantt');
  await until(() => page(env).querySelector('.gantt-bar'));
  assert.equal(page(env).querySelectorAll('.gantt-handle').length, 0);
  assert.equal(page(env).querySelector('[data-role="planning-tools"]'), null);
  assert.match(page(env).textContent, /lecture seule/i);
  key(page(env).querySelector('.gantt-bar'), 'ArrowRight');
  assert.equal(
    disk(env, 'tasks.json').tasks.every((t) => t.mode === 'auto'),
    true,
  );
  env.app.stop();
});

test('Kanban : colonnes et compteurs, déplacement d’une carte (statut persisté, journalisé), filtres', async () => {
  const env = await planningEnv();
  const { a } = await seedChain(env);
  await open(env, 'kanban');
  const column = (status) => page(env).querySelector(`.kanban-column[data-status="${status}"]`);
  await until(() => column('todo'));
  assert.equal(column('todo').querySelector('[data-role="count"]').textContent, '2');
  assert.equal(column('done').querySelector('[data-role="count"]').textContent, '0');
  const select = column('todo').querySelector(`[data-task-id="${a.id}"] select`);
  select.value = 'in_progress';
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
  await until(() => column('in_progress').querySelector(`[data-task-id="${a.id}"]`));
  assert.equal(column('todo').querySelector('[data-role="count"]').textContent, '1');
  assert.equal(disk(env, 'tasks.json').tasks.find((t) => t.id === a.id).status, 'in_progress');
  await until(() =>
    disk(env, 'audit.json').entries.some((e) => e.action === 'task.update' && e.objectId === a.id && e.newValue?.status === 'in_progress'),
  );
  // filtre par priorité
  const filter = page(env).querySelector('select[name="priority"]');
  filter.value = 'high';
  filter.dispatchEvent(new window.Event('change', { bubbles: true }));
  await until(() => page(env).querySelectorAll('.kanban-card').length === 1);
  env.app.stop();
});

test('PERT : nœuds avec durées, dates au plus tôt/tard et marges ; chemin critique', async () => {
  const env = await planningEnv();
  await seedChain(env);
  await open(env, 'pert');
  await until(() => page(env).querySelector('.pert-node'));
  assert.equal(page(env).querySelectorAll('.pert-node').length, 3);
  assert.equal(page(env).querySelectorAll('.pert-node--critical').length, 3);
  assert.match(page(env).querySelector('.pert-node').textContent, /Durée 3 j/);
  assert.match(page(env).querySelector('.pert-node').getAttribute('aria-label'), /marge totale 0/);
  env.app.stop();
});

test('calendrier : échéances du mois et jalons', async () => {
  const env = await planningEnv();
  await seedChain(env);
  await open(env, 'calendrier');
  await until(() => page(env).querySelector('[data-day]'));
  assert.match(page(env).querySelector('[data-day="2026-03-04"]').textContent, /Analyse/);
  assert.match(page(env).querySelector('[data-day="2026-03-06"]').textContent, /Jalon : Revue/);
  env.app.stop();
});

test('baseline : définie depuis l’écran, puis comparaison prévu / réalisé / restant après un décalage', async () => {
  const env = await planningEnv();
  const { a } = await seedChain(env);
  await open(env, 'baseline');
  await until(() => /Aucune baseline/.test(view(env).textContent));
  page(env).querySelector('[data-action="set-baseline"]').click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="name"]'), 'Plan initial');
  dlg.querySelector('form').requestSubmit();
  await until(() => !dialog() && view(env).querySelector('select'));
  await env.planning.updateTask(a.id, { durationDays: 5 });
  env.app.router.navigate(`/projets/${env.project.id}/planning/tableau`);
  await open(env, 'baseline');
  await until(() => view(env).querySelector('table'));
  assert.match(view(env).textContent, /Plan initial/);
  assert.match(view(env).textContent, /écart : \+2 j/);
  assert.match(view(env).textContent, /En retard/);
  env.app.stop();
});

test('anomalies : retards signalés dans un panneau clair', async () => {
  const env = await planningEnv();
  const { project } = await env.service.create(
    projectInput(env.manager.id, { code: 'PRJ-2026-077', name: 'Projet en retard', plannedStart: '2026-01-05', plannedEnd: '2026-12-31' }),
  );
  await env.planning.createTask(project.id, { name: 'Tâche en retard', mode: 'manual', start: '2026-02-02', durationDays: 3 });
  await env.planning.createMilestone(project.id, { name: 'Jalon dépassé', date: '2026-02-10' });
  env.app.router.navigate(`/projets/${project.id}/planning/tableau`);
  await until(() => page(env).querySelector('[data-role="issues"]'));
  const issues = page(env).querySelector('[data-role="issues"]');
  assert.match(issues.querySelector('summary').textContent, /Anomalies du planning \(2\)/);
  assert.equal(issues.querySelectorAll('li[data-code="late"]').length, 1);
  assert.equal(issues.querySelectorAll('li[data-code="milestone-late"]').length, 1);
  assert.match(issues.textContent, /Attention : /);
  env.app.stop();
});

test('suppression et duplication depuis le tableau', async () => {
  const env = await planningEnv();
  const { a } = await seedChain(env);
  await open(env, 'tableau');
  const act = async (action, name) =>
    (
      await until(() =>
        [...page(env).querySelectorAll(`[data-action="${action}"]`)].find(
          (b) => b.getAttribute('aria-label') === `${action === 'duplicate-task' ? 'Dupliquer' : 'Supprimer'} ${name}`,
        ),
      )
    ).click();
  await act('duplicate-task', 'Conception');
  await until(() => disk(env, 'tasks.json').tasks.length === 3);
  await act('delete-task', 'Analyse');
  (await until(() => dialog()?.querySelector('[data-action="confirm"]'))).click();
  await until(() => disk(env, 'tasks.json').tasks.find((t) => t.id === a.id)?.deletedAt);
  assert.equal(
    disk(env, 'tasks.json')
      .tasks.filter((t) => !t.deletedAt)
      .every((t) => (t.dependencies ?? []).every((d) => d.taskId !== a.id)),
    true,
  );
  env.app.stop();
});

test('hors ligne : création mise en attente et signalée, écrite à la reprise', async () => {
  const env = await planningEnv();
  await open(env, 'tableau');
  env.mockFs.setPermission(env.folder, 'prompt');
  (await until(() => page(env).querySelector('[data-action="new-task"]'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="name"]'), 'Tâche hors ligne');
  dlg.querySelector('form').requestSubmit();
  await until(() => /Modification en attente/.test(env.root.querySelector('[aria-live]').textContent));
  assert.equal(disk(env, 'tasks.json').tasks.length, 0);
  env.mockFs.setPermission(env.folder, 'granted');
  await env.app.onedrive.engine.flush();
  assert.equal(disk(env, 'tasks.json').tasks[0].name, 'Tâche hors ligne');
  env.app.stop();
});

test('réglages du planning : jours fériés et workflow (Administrateur) ; Gestionnaire refusé', async () => {
  const env = await planningEnv();
  env.app.router.navigate('/parametres/planning');
  await until(() => page(env).querySelector('form[data-form="holiday"]'));
  const form = page(env).querySelector('form[data-form="holiday"]');
  typeInto(form.elements.date, '2026-03-04');
  typeInto(form.elements.label, 'Jour férié (test)');
  form.requestSubmit();
  await until(() => disk(env, 'settings.json').holidays?.[0]?.date === '2026-03-04');
  page(env).querySelector('[data-action="add-status"]').click();
  const row = [...page(env).querySelectorAll('[data-row="status"]')].at(-1);
  typeInto(row.querySelector('[name="code"]'), 'blocked');
  typeInto(row.querySelector('[name="label"]'), 'Bloqué');
  page(env).querySelector('[data-action="save-workflow"]').click();
  await until(() => disk(env, 'settings.json').workflows?.[0]?.statuses.some((s) => s.code === 'blocked'));
  await switchRole(env, 'manager');
  env.app.router.navigate('/parametres/planning');
  assert.equal(env.win.location.hash, '#/');
  env.app.stop();
});

test('fiche projet : les liens du planning sont dans les onglets Planning ET Tâches', async () => {
  const env = await planningEnv();
  env.app.router.navigate(`/projets/${env.project.id}`);
  await until(() => page(env).querySelector('[role="tablist"]'));
  const panels = [...page(env).querySelectorAll('[role="tabpanel"]')];
  for (const index of [2, 3]) assert.equal(panels[index].querySelectorAll('[data-role="planning-links"] a').length, 6, `onglet ${index}`);
  assert.doesNotMatch(page(env).textContent, /null/);
  env.app.stop();
});

test('fiche projet : liens vers les vues du planning', async () => {
  const env = await planningEnv();
  env.app.router.navigate(`/projets/${env.project.id}/planning`);
  await until(() => page(env).querySelector('[data-role="planning-links"]'));
  const hrefs = [...page(env).querySelectorAll('[data-role="planning-links"] a')].map((a) => a.getAttribute('href'));
  assert.ok(hrefs.includes(`#/projets/${env.project.id}/planning/gantt`));
  assert.ok(hrefs.includes(`#/projets/${env.project.id}/planning/kanban`));
  env.app.stop();
});

test('300 tâches : planning chargé, Gantt virtualisé et fluide', async () => {
  const env = await planningEnv();
  const tasks = Array.from({ length: 300 }, (_, i) => ({
    id: `tsk_${String(i).padStart(26, '0')}`,
    projectId: env.project.id,
    name: `Tâche ${i}`,
    kind: 'task',
    mode: 'auto',
    durationDays: 1 + (i % 4),
    status: 'todo',
    priority: 'medium',
    progress: 0,
    order: i + 1,
    dependencies: i ? [{ taskId: `tsk_${String(i - 1).padStart(26, '0')}`, type: 'FS', lagDays: 0 }] : [],
  }));
  const file = await sealEnvelope({ ...createEmptyEnvelope('tasks'), tasks }, { now: env.clock.t, updatedBy: 'usr_SEED' });
  env.mockFs.setFile(env.folder, 'tasks.json', JSON.stringify(file));
  await env.planning.recompute(env.project.id); // calcule et enregistre les dates (comme après toute modification)
  const started = performance.now();
  await open(env, 'gantt');
  const chart = await until(() => page(env).querySelector('.gantt .gantt-bar'));
  assert.ok(performance.now() - started < 3000, 'rendu initial');
  assert.ok(page(env).querySelector('.gantt').querySelectorAll('.gantt-bar').length < 60, 'nœuds SVG bornés');
  assert.equal(chart.closest('.gantt').querySelector('.gantt__rows').style.height, `${300 * 30}px`);
  await open(env, 'kanban');
  assert.equal(page(env).querySelector('.kanban-column[data-status="todo"] [data-role="count"]').textContent, '300');
  env.app.stop();
});

test('accessibilité : régions nommées, navigation au clavier, libellés des commandes', async () => {
  const env = await planningEnv();
  await seedChain(env);
  await open(env, 'gantt');
  await until(() => page(env).querySelector('.gantt-bar'));
  assert.ok(page(env).querySelector('nav[aria-label="Vues du planning"] [aria-current="page"]'));
  assert.equal(page(env).querySelector('.gantt').getAttribute('tabindex'), '0');
  const unnamed = [...page(env).querySelectorAll('button, select, input')].filter(
    (el) =>
      !(
        el.textContent.trim() ||
        el.getAttribute('aria-label') ||
        el.closest('label') ||
        (el.id && page(env).querySelector(`label[for="${el.id}"]`))
      ),
  );
  assert.deepEqual(
    unnamed.map((el) => el.outerHTML.slice(0, 80)),
    [],
  );
  env.app.stop();
});
