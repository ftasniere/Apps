import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portfolioEnv } from '../../helpers/portfolio-env.js';
import { createEmptyEnvelope, sealEnvelope } from '../../../src/data/envelope.js';
import { computeSchedule } from '../../../src/modules/planning/schedule-service.js';
import { computeCriticalPath } from '../../../src/modules/planning/critical-path-service.js';
import { createCalendar, toDay } from '../../../src/modules/planning/calendar.js';

/**
 * Budgets de performance (mesurés sur la machine de développement, avec une marge pour les variations d'exécution).
 * Mesures avant correction M1 : une action = 263 ms à 5 000 entrées d'audit, 1 159 ms à 20 000.
 * Mesures actuelles (médiane de 3) : 88 ms et 437 ms au repos ; jusqu'à 140 ms et 680 ms avec 4 exécutions en parallèle (mémoire, GC).
 * Chaque budget se place entre le pire cas sain mesuré et la valeur d'avant correction : il détecte une régression sans échouer sous charge.
 */
const BUDGET = { auditAction5k: 200, auditAction20k: 900, consolidation: 400, planning3000: 400, read5mb: 200 };

const seed = async (env, domain, extra) =>
  env.mockFs.setFile(
    env.root,
    `${domain}.json`,
    JSON.stringify(await sealEnvelope({ ...createEmptyEnvelope(domain), ...extra }, { now: Date.now(), updatedBy: 'usr_SEED' })),
  );
const timed = async (fn) => {
  const t = performance.now();
  await fn();
  return performance.now() - t;
};
/** Médiane de plusieurs mesures : un pic isolé (machine chargée, ramasse-miettes) ne fait plus échouer un budget. */
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const timedMedian = async (fn, runs = 3) => {
  const samples = [];
  for (let i = 0; i < runs; i += 1) samples.push(await timed(() => fn(i)));
  return median(samples);
};

test('M1 : une action utilisateur reste rapide quand le journal d’audit grossit (budget par taille)', async () => {
  const env = await portfolioEnv();
  const project = await env.mk();
  const run = async (n, budget) => {
    const entries = Array.from({ length: n }, (_, i) => ({
      id: `aud_${i}`,
      at: new Date(2026, 0, 1, 0, 0, i % 3600).toISOString(),
      actorId: 'usr_X',
      action: 'task.update',
      objectType: 'task',
      objectId: `tsk_${i}`,
      oldValue: { name: 'ancien nom de tâche' },
      newValue: { name: 'nouveau nom de tâche' },
    }));
    await seed(env, 'audit', { entries });
    await env.engine.refresh();
    await env.mgr.governance.risks.create(project.id, { kind: 'risk', title: 'Échauffement', probability: 2, impact: 2 });
    const ms = await timedMedian((i) =>
      env.mgr.governance.risks.create(project.id, { kind: 'risk', title: `R${n}-${i}`, probability: 2, impact: 2 }),
    );
    console.log(`PERF audit ${n} entrées : ${Math.round(ms)} ms (budget ${budget})`);
    assert.ok(ms < budget, `${Math.round(ms)} ms ≥ ${budget} ms à ${n} entrées d'audit`);
  };
  await run(5000, BUDGET.auditAction5k);
  await run(20000, BUDGET.auditAction20k);
});

test('consolidation, rapports et alertes sur 300 projets / 6 000 tâches', async () => {
  const env = await portfolioEnv();
  const N = 300;
  const projects = Array.from({ length: N }, (_, i) => ({
    id: `prj_${String(i).padStart(26, '0')}`,
    code: `PRJ-2026-${String(i).padStart(4, '0')}`,
    name: `Projet ${i}`,
    status: ['idea', 'in_progress', 'closed'][i % 3],
    priority: 'medium',
    managerId: env.manager.id,
    progress: i % 100,
    plannedStart: '2026-01-05',
    plannedEnd: '2026-12-18',
    budget: {
      planned: { amountMinor: 100000 + i, currency: 'EUR' },
      committed: { amountMinor: 90000, currency: 'EUR' },
      spent: { amountMinor: 50000, currency: 'EUR' },
    },
    createdAt: new Date().toISOString(),
  }));
  const tasks = Array.from({ length: N * 20 }, (_, i) => ({
    id: `tsk_${i}`,
    projectId: projects[i % N].id,
    kind: 'task',
    name: `T${i}`,
    durationDays: 5,
    progress: i % 100,
    status: 'todo',
    assigneeId: env.manager.id,
    mode: 'auto',
    priority: 'medium',
    dependencies: [],
    order: i,
  }));
  await seed(env, 'projects', { projects });
  await seed(env, 'tasks', { tasks });
  await env.engine.refresh();
  const m = env.pf('manager');
  await m.portfolio.overview({}); // échauffement
  for (const [label, fn] of [
    ['portfolio.overview', () => m.portfolio.overview({})],
    ['reports.generate', () => m.reports.generate('progress', {})],
    ['alerts.list', () => m.governance.alerts.list()],
    ['projects.kpis', () => m.projects.service.kpis()],
  ]) {
    const ms = await timedMedian(fn);
    console.log(`PERF ${label} : ${Math.round(ms)} ms (budget ${BUDGET.consolidation})`);
    assert.ok(ms < BUDGET.consolidation, `${label} : ${Math.round(ms)} ms`);
  }
});

test('planning : 3 000 tâches planifiées et chemin critique calculés rapidement', () => {
  const tasks = Array.from({ length: 3000 }, (_, i) => ({
    id: `t${i}`,
    name: `T${i}`,
    kind: 'task',
    mode: 'auto',
    durationDays: 3,
    progress: 0,
    dependencies:
      i > 0 ? [{ taskId: `t${i - 1}`, type: 'FS', lagDays: 0 }, ...(i > 5 ? [{ taskId: `t${i - 5}`, type: 'FS', lagDays: 0 }] : [])] : [],
  }));
  const calendar = createCalendar();
  const samples = [];
  for (let i = 0; i < 3; i += 1) {
    const t = performance.now();
    computeSchedule({ tasks, milestones: [], calendar, projectStart: toDay('2026-03-02') });
    computeCriticalPath({ nodes: tasks, calendar, projectStart: toDay('2026-03-02') });
    samples.push(performance.now() - t);
  }
  const ms = median(samples);
  console.log(`PERF planning 3000 tâches : ${Math.round(ms)} ms (budget ${BUDGET.planning3000})`);
  assert.ok(ms < BUDGET.planning3000, `${Math.round(ms)} ms`);
});

test('lecture d’un fichier de plusieurs Mo : rapide et sans recalcul quand il est inchangé', async () => {
  const env = await portfolioEnv();
  const tasks = Array.from({ length: 20000 }, (_, i) => ({
    id: `tsk_${i}`,
    projectId: 'prj_X',
    kind: 'task',
    name: `Tâche numéro ${i} avec un libellé assez long`,
    durationDays: 5,
    progress: i % 100,
    status: 'todo',
    mode: 'auto',
    priority: 'medium',
    dependencies: [],
    order: i,
  }));
  await seed(env, 'tasks', { tasks });
  await env.engine.read('tasks'); // 1ʳᵉ lecture : analyse et empreinte
  const size = env.mockFs.getFileText(env.root, 'tasks.json').length / 1e6;
  const hashes = env.onedrive.fileStore.metrics().hashes;
  const ms = await timedMedian(async () => {
    for (let i = 0; i < 10; i += 1) await env.engine.read('tasks');
  });
  console.log(`PERF 10 lectures de ${size.toFixed(1)} Mo : ${Math.round(ms)} ms (avant correction ≈ 1 400 ms)`);
  assert.equal(env.onedrive.fileStore.metrics().hashes, hashes, 'aucun recalcul d’empreinte');
  assert.ok(ms < BUDGET.read5mb * 10, `${Math.round(ms)} ms pour dix lectures`);
});
