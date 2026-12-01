import { seededEnv, fakeAuth } from './projects.js';
import { projectInput } from './project-fixtures.js';
import { createGovernance } from '../../src/composition/governance.js';

/** Environnement de gouvernance : un projet, deux personnes, services pour chaque profil. */
export async function governanceEnv(options = {}) {
  const env = await seededEnv(options);
  const { project } = await env
    .as('manager')
    .service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const governance = (role) =>
    createGovernance({
      engine: env.engine,
      auth: fakeAuth(role),
      audit: env.audit,
      projectService: env.as(role).service,
      auditRepo: env.as(role).repos.audit,
      customFields: env.as(role).customFields,
      now: env.now,
    });
  return { ...env, project, governance, gov: governance('manager'), adminGov: governance('admin') };
}

export const riskInput = (ownerId, extra = {}) => ({
  kind: 'risk',
  title: 'Fournisseur défaillant',
  probability: 3,
  impact: 4,
  strategy: 'mitigate',
  ownerId,
  ...extra,
});
export const actionInput = (ownerId, extra = {}) => ({
  title: 'Qualifier un second fournisseur',
  ownerId,
  dueDate: '2026-04-15',
  ...extra,
});
