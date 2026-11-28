import { seededEnv, fakeAuth } from './projects.js';
import { projectInput } from './project-fixtures.js';
import { createPlanning } from '../../src/composition/planning.js';
import { createGovernance } from '../../src/composition/governance.js';
import { createDocuments } from '../../src/composition/documents.js';

/** Environnement « Documentation projet » : un projet, deux personnes, services pour chaque profil (faux dossier OneDrive). */
export async function documentsEnv(options = {}) {
  const env = await seededEnv(options);
  const { project } = await env
    .as('manager')
    .service.create(
      projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31', deliverables: [{ name: 'Livrable A' }] }),
    );
  const build = (role, userId) => {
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
    const documents = createDocuments({
      ...common,
      projectService: projects.service,
      customFields: projects.customFields,
      notifications: projects.notifications,
      planning,
      governance,
      attachments: { write: (dirs, name, data) => env.onedrive.fileStore.writeAttachment(dirs, name, data) },
      organization: async () => ({ name: 'Organisation Exemple' }),
    });
    return { ...documents, planning, governance, projects };
  };
  const input = (extra = {}) => ({ projectId: project.id, title: 'Charte du projet', type: 'charter', authorId: env.manager.id, ...extra });
  return {
    ...env,
    project,
    docs: build,
    mgr: build('manager', 'usr_MANAGER'),
    adm: build('admin', 'usr_ADMIN'),
    usr: build('user'),
    input,
    rejects: (code) => (error) => error.code === code,
  };
}
