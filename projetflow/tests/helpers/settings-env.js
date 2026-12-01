import { seededEnv, fakeAuth } from './projects.js';
import { createSettings } from '../../src/composition/settings.js';
import { createPlanning } from '../../src/composition/planning.js';
import { createGovernance } from '../../src/composition/governance.js';

/** Environnement de paramétrage : dossier de données prêt, personnes, services pour chaque profil. */
export async function settingsEnv(options = {}) {
  const env = await seededEnv(options);
  const settings = (role, userId) => {
    const auth = fakeAuth(role, userId);
    const projects = env.as(role, userId);
    const common = { engine: env.engine, auth, audit: env.audit, now: env.now };
    const assembled = {}; // le planning et la gouvernance lisent la configuration du paramétrage (jours ouvrés, seuils)
    const planning = createPlanning({
      ...common,
      projectService: projects.service,
      customFields: projects.customFields,
      getWeekdays: async () => (await assembled.settings.getOrg()).weekdays,
    });
    const governance = createGovernance({
      ...common,
      projectService: projects.service,
      customFields: projects.customFields,
      auditRepo: projects.repos.audit,
      getThresholds: () => assembled.settings.getThresholds(),
    });
    Object.assign(assembled, createSettings({ ...common, projects, planning, governance }));
    return { ...assembled, planning, governance };
  };
  return { ...env, settings, admin_: settings('admin'), mgr: settings('manager'), usr: settings('user') };
}

export const rejects = (code) => (e) => e.code === code;
