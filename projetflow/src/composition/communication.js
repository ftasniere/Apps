/** Racine de composition du module « Communication projet » : dépôts → contexte → services. Aucun accès direct à OneDrive. */
import { createCommunicationRepository } from '../data/repositories/communication-repository.js';
import { createStakeholderRepository } from '../data/repositories/stakeholder-repository.js';
import { createMeetingRepository } from '../data/repositories/meeting-repository.js';
import { createCommunicationPlanRepository } from '../data/repositories/communication-plan-repository.js';
import { createCommunicationNotificationRepository } from '../data/repositories/notification-repository.js';
import { createCommunicationContext } from '../modules/communication/communication-context.js';
import { createCommunicationService } from '../modules/communication/communication-service.js';
import { createStakeholderService } from '../modules/communication/stakeholder-service.js';
import { createCommunicationPlanService } from '../modules/communication/communication-plan-service.js';
import { createMessageTemplateService } from '../modules/communication/message-template-service.js';
import { createMeetingService } from '../modules/communication/meeting-service.js';
import { createNotificationService } from '../modules/communication/notification-service.js';

export function createCommunication({
  engine,
  auth,
  audit,
  projectService,
  customFields,
  notifications,
  planning,
  governance,
  documents = null,
  organization = null,
  now = Date.now,
}) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const base = { engine, assertCan, actorId, now };
  const repos = {
    communication: createCommunicationRepository(base),
    stakeholders: createStakeholderRepository(base),
    meetings: createMeetingRepository(base),
    plan: createCommunicationPlanRepository(base),
    notifications: createCommunicationNotificationRepository(base),
  };
  const ctx = createCommunicationContext({ auth, audit, projectService, notifications, now });
  /** Objets liables : existence vérifiée dans le projet (jamais un identifiant fantôme). */
  const linkResolvers = {
    decision: async (projectId) => (await governance.decisions.list(projectId)).map((d) => ({ id: d.id, label: d.subject })),
    risk: async (projectId) => (await governance.risks.list(projectId)).map((r) => ({ id: r.id, label: r.title })),
    milestone: async (projectId) => (await planning.service.load(projectId)).milestones.map((m) => ({ id: m.id, label: m.name })),
    meeting: async (projectId) =>
      (await repos.meetings.snapshot()).meetings.filter((m) => m.projectId === projectId).map((m) => ({ id: m.id, label: m.title })),
    document: async (projectId) => {
      if (!documents) return [];
      const { items } = await documents.service.list({ filters: { projectIds: [projectId] } }, { page: 1, size: 1_000_000 });
      return items.map((d) => ({ id: d.id, label: d.title }));
    },
  };

  const communications = createCommunicationService(ctx, {
    repo: repos.communication,
    stakeholderRepo: repos.stakeholders,
    customFields,
    linkResolvers,
    decisionsOf: (projectId) => governance.decisions.list(projectId),
  });
  const stakeholders = createStakeholderService(ctx, { repo: repos.stakeholders, communicationRepo: repos.communication, customFields });
  const plan = createCommunicationPlanService(ctx, {
    repo: repos.plan,
    communicationRepo: repos.communication,
    communications,
    customFields,
  });
  const templates = createMessageTemplateService(ctx, {
    repo: repos.communication,
    communicationRepo: repos.communication,
    governance,
    planning,
    organization,
  });
  const meetings = createMeetingService(ctx, {
    repo: repos.meetings,
    templatesRepo: repos.communication,
    governance,
    planning,
    documents,
    customFields,
  });
  const notificationCenter = createNotificationService(ctx, { repo: repos.notifications, governance, documents, meetings });
  return { repos, ctx, communications, stakeholders, plan, templates, meetings, notificationCenter, linkResolvers };
}
