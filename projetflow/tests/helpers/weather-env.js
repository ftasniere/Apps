import { communicationEnv } from './communication-env.js';
import { fakeAuth } from './projects.js';
import { createWeather } from '../../src/composition/weather.js';

/** Environnement « Météo projet » : tout l'environnement de communication + services météo pour chaque profil. */
export async function weatherEnv(options = {}) {
  const env = await communicationEnv(options);
  const downloads = [];
  const extend = (role, userId) => {
    const base = env.comm(role, userId);
    const auth = fakeAuth(role, userId);
    const weather = createWeather({
      engine: env.engine,
      auth,
      audit: env.audit,
      projectService: base.projects.service,
      customFields: base.projects.customFields,
      planning: base.planning,
      governance: base.governance,
      communication: base,
      documents: base.documents,
      attachments: { write: (dirs, name, data) => env.onedrive.fileStore.writeAttachment(dirs, name, data) },
      download: (file) => downloads.push(file),
      organization: async () => ({ name: 'Organisation Exemple' }),
      now: env.now,
    });
    return { ...base, ...weather };
  };
  const period = (extra = {}) => ({ start: '2026-03-01', end: '2026-03-31', label: 'Mars 2026', ...extra });
  const input = (extra = {}) => ({ projectId: env.project.id, period: period(), ...extra });
  return {
    ...env,
    w: extend,
    wmgr: extend('manager', 'usr_MANAGER'),
    wadm: extend('admin', 'usr_ADMIN'),
    wusr: extend('user'),
    period,
    winput: input,
    downloads,
  };
}
