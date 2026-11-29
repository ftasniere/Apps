/** Racine de composition du module projets : dépôts → services. Aucun accès direct à OneDrive. */
import { createProjectRepository } from '../data/repositories/project-repository.js';
import { createResourceRepository } from '../data/repositories/resource-repository.js';
import { createSettingsRepository } from '../data/repositories/settings-repository.js';
import { createAuditRepository } from '../data/repositories/audit-repository.js';
import { createWorkflowService } from '../modules/settings/workflow-service.js';
import { createNotificationsService } from '../modules/settings/notifications-service.js';
import { createCustomFieldsService } from '../modules/settings/custom-fields-service.js';
import { createProjectService } from '../modules/projects/project-service.js';

/** Entrées d'audit recopiées dans audit.json (OneDrive). Les événements de sécurité et de synchronisation restent locaux. */
export const forwardToSharedAudit = (entry) =>
  entry.action !== 'document.consult' && // journal de consultation : local au poste (aucune écriture OneDrive provoquée par une lecture)
  /^(project|resource|customfield|task|milestone|baseline|schedule|workflow|holiday|risk|riskaction|decision|change|meeting|governance|alert|settings|approval|portfolio|program|initiative|direction|objective|scoring|view|snapshot|report|document|communication|stakeholder|commplan|commnotif|weather|presentation|methodology)\./.test(
    entry.action,
  );

export function createProjects({ engine, auth, audit, now = Date.now }) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const shared = { engine, assertCan, actorId, now };
  const repos = {
    projects: createProjectRepository(shared),
    resources: createResourceRepository(shared),
    settings: createSettingsRepository(shared),
    audit: createAuditRepository({ engine, assertCan }),
  };
  const customFields = createCustomFieldsService({ repo: repos.settings, listResources: () => repos.resources.list(), auth, audit, now });
  const notifications = createNotificationsService({ repo: repos.settings, auth, audit, now });
  const lifecycle = createWorkflowService({
    repo: repos.settings,
    getProject: (id) => repos.projects.get(id),
    listProjects: () => repos.projects.list(),
    notifications,
    auth,
    audit,
    now,
  });
  const service = createProjectService({ repos, customFields, lifecycle, auth, audit, engine, now });
  return { service, customFields, lifecycle, notifications, repos, sharedAuditSink: repos.audit.sink };
}
