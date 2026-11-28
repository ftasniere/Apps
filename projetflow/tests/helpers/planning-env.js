import { seededEnv, fakeAuth } from './projects.js';
import { projectInput } from './project-fixtures.js';
import { createPlanning } from '../../src/composition/planning.js';
import { createEmptyEnvelope, sealEnvelope } from '../../src/data/envelope.js';

/** Environnement de planning : un projet commençant le lundi 2026-03-02, services pour chaque profil. */
export async function planningEnv(options = {}) {
  const env = await seededEnv(options);
  const { project } = await env
    .as('manager')
    .service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const planning = (role) =>
    createPlanning({
      engine: env.engine,
      auth: fakeAuth(role),
      audit: env.audit,
      projectService: env.as(role).service,
      customFields: env.as(role).customFields,
      now: env.now,
    });
  const manager = planning('manager');
  return {
    ...env,
    project,
    planning,
    svc: manager.service,
    settings: planning('admin').settings,
    tasksFile: () => env.disk('tasks.json'),
    revision: () => env.disk('tasks.json').revision,
    names: () => Object.fromEntries(env.disk('tasks.json').tasks.map((t) => [t.name, t])),
    /** Remplace tasks.json par un jeu de données généré (tests de volume). */
    async seedTasks(tasks, milestones = []) {
      const file = await sealEnvelope({ ...createEmptyEnvelope('tasks'), tasks, milestones }, { now: env.now(), updatedBy: 'usr_SEED' });
      env.mockFs.setFile(env.root, 'tasks.json', JSON.stringify(file));
    },
  };
}
