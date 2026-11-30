import { methodologyEnv } from './methodology-env.js';
import { fakeAuth } from './projects.js';
import { createIntegration } from '../../src/composition/integration.js';

/** Environnement « Intégration » : tous les modules pour chaque profil + service de liens `entityLinks` (jamais `links`, nom du service des documents). */
/** Magasin clé/valeur en mémoire (préférences locales au poste). */
export const memoryKv = () => {
  const map = new Map();
  return {
    get: async (k) => (map.has(k) ? structuredClone(map.get(k)) : undefined),
    set: async (k, v) => void map.set(k, structuredClone(v)),
    map,
  };
};

export async function integrationEnv(options = {}) {
  const env = await methodologyEnv(options);
  const kv = memoryKv();
  /** Modules désactivés par l'Administrateur (modifiable pendant le test). */
  const disabled = new Set();
  const build = (role, userId) => {
    const m = env.m(role, userId);
    return {
      ...m,
      ...createIntegration({
        auth: fakeAuth(role, userId),
        audit: env.audit,
        kv,
        eventNotifications: m.projects.notifications,
        now: env.now,
        enabled: (code) => !disabled.has(code),
        projectService: m.projects.service,
        planning: m.planning,
        governance: m.governance,
        documents: m.documents,
        communication: env.comm(role, userId),
        weather: env.w(role, userId),
        methodology: { repos: m.repos, recommendations: m.recommendations, usage: m.usage },
      }),
    };
  };
  const docInput = (extra = {}) => ({
    projectId: env.project.id,
    title: 'Charte du projet',
    type: 'charter',
    authorId: env.manager.id,
    ...extra,
  });
  const commInput = (extra = {}) => ({
    projectId: env.project.id,
    type: 'info_note',
    title: 'Point d’avancement',
    audience: 'sponsor',
    channel: 'email',
    content: 'Le projet avance.',
    approverId: env.sponsor.id,
    ...extra,
  });
  const meetingInput = (extra = {}) => ({
    projectId: env.project.id,
    type: 'steering',
    title: 'Comité n°1',
    scheduledAt: '2099-04-02T09:30:00Z',
    duration: 60,
    location: 'Salle Atlas',
    organizerId: env.manager.id,
    secretaryId: env.sponsor.id,
    participants: [env.manager.id],
    agenda: [{ title: 'Avancement' }],
    ...extra,
  });
  /** Un projet « vivant » : risque, décision, tâche, jalon, document, communication, réunion. */
  async function world() {
    const mgr = integration.mgr;
    const risk = await mgr.governance.risks.create(env.project.id, {
      kind: 'risk',
      title: 'Fournisseur défaillant',
      probability: 4,
      impact: 5,
      ownerId: env.manager.id,
    });
    const decision = await mgr.governance.decisions.create(env.project.id, { subject: 'Choix de l’hébergeur' });
    const { task } = await mgr.planning.service.createTask(env.project.id, { name: 'Analyse du besoin', durationDays: 3 });
    const { milestone } = await mgr.planning.service.createMilestone(env.project.id, { name: 'Go', mode: 'manual', date: '2099-06-01' });
    const doc = await mgr.documents.service.create(docInput());
    const comm = await env.comm('manager', 'usr_MANAGER').communications.create(commInput());
    const meeting = await env.comm('manager', 'usr_MANAGER').meetings.create(meetingInput());
    return { risk, decision, task, milestone, doc, comm, meeting };
  }
  const integration = {
    ...env,
    kv,
    disabled,
    il: build,
    mgr: build('manager', 'usr_MANAGER'),
    adm: build('admin', 'usr_ADMIN'),
    usr: build('user'),
    docInput,
    commInput,
    meetingInput,
  };
  integration.world = world;
  return integration;
}
