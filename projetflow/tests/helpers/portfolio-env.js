import { seededEnv, fakeAuth } from './projects.js';
import { projectInput } from './project-fixtures.js';
import { createPlanning } from '../../src/composition/planning.js';
import { createGovernance } from '../../src/composition/governance.js';
import { createPortfolio } from '../../src/composition/portfolio.js';

/** Environnement du portefeuille : deux personnes, services de portefeuille / rapports / exports pour chaque profil. */
export async function portfolioEnv(options = {}) {
  const env = await seededEnv(options);
  const pf = (role, userId) => {
    const auth = fakeAuth(role, userId);
    const projects = env.as(role, userId);
    const common = { engine: env.engine, auth, audit: env.audit, now: env.now };
    const planning = createPlanning({ ...common, projectService: projects.service, customFields: projects.customFields });
    const governance = createGovernance({
      ...common,
      projectService: projects.service,
      customFields: projects.customFields,
      auditRepo: projects.repos.audit,
    });
    const portfolio = createPortfolio({ ...common, projects, planning, governance });
    return { ...portfolio, planning, governance, projects };
  };
  const mk = (extra = {}) =>
    env
      .as('manager')
      .service.create(projectInput(env.manager.id, extra))
      .then((r) => r.project);
  return { ...env, pf, mgr: pf('manager'), adm: pf('admin'), usr: pf('user'), mk };
}

export const rejects = (code) => (e) => e.code === code;
