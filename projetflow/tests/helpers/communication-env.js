import { seededEnv, fakeAuth } from './projects.js';
import { projectInput } from './project-fixtures.js';
import { createPlanning } from '../../src/composition/planning.js';
import { createGovernance } from '../../src/composition/governance.js';
import { createDocuments } from '../../src/composition/documents.js';
import { createCommunication } from '../../src/composition/communication.js';

/** Environnement « Communication projet » : un projet, deux personnes (chef de projet, sponsor), services pour chaque profil. */
export async function communicationEnv(options = {}) {
  const env = await seededEnv(options);
  const { project } = await env
    .as('manager')
    .service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31', sponsorId: env.sponsor.id }));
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
    });
    const communication = createCommunication({
      ...common,
      projectService: projects.service,
      customFields: projects.customFields,
      notifications: projects.notifications,
      planning,
      governance,
      documents,
      organization: async () => ({ name: 'Organisation Exemple' }),
    });
    return { ...communication, planning, governance, documents, projects };
  };
  const input = (extra = {}) => ({
    projectId: project.id,
    type: 'info_note',
    title: 'Point d’avancement',
    audience: 'sponsor',
    channel: 'email',
    content: 'Le projet avance conformément au planning.',
    approverId: env.sponsor.id,
    ...extra,
  });
  const people = (extra = {}) => ({
    projectId: project.id,
    name: 'Camille Client',
    role: 'Responsable métier',
    organization: 'Direction métier',
    influence: 4,
    interest: 5,
    supportLevel: 'supporter',
    preferredChannel: 'email',
    communicationFrequency: 'monthly',
    contactReference: 'camille.client@exemple.test',
    ...extra,
  });
  return {
    ...env,
    project,
    comm: build,
    mgr: build('manager', 'usr_MANAGER'),
    adm: build('admin', 'usr_ADMIN'),
    usr: build('user'),
    input,
    people,
    rejects: (code) => (error) => error.code === code,
  };
}

/** Une communication validée (prête à être diffusée) : brouillon → revue → validation par l'Administrateur. */
export async function validatedCommunication(env, extra = {}) {
  const created = await env.mgr.communications.create(env.input(extra));
  await env.mgr.communications.submit(created.id);
  return env.adm.communications.validate(created.id, { decision: 'approved', comment: 'Conforme' });
}
