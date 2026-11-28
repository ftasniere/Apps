/** Racine de composition du module projets : dépôts → services. Aucun accès direct à OneDrive. */
import { createProjectRepository } from '../data/repositories/project-repository.js';
import { createResourceRepository } from '../data/repositories/resource-repository.js';
import { createCustomFieldRepository } from '../data/repositories/custom-field-repository.js';
import { createAuditRepository } from '../data/repositories/audit-repository.js';
import { createCustomFieldService } from '../modules/settings/custom-field-service.js';
import { createProjectService } from '../modules/projects/project-service.js';

/** Entrées d'audit recopiées dans audit.json (OneDrive). Les événements de sécurité et de synchronisation restent locaux. */
export const forwardToSharedAudit = (entry) =>
  /^(project|resource|customfield|task|milestone|baseline|schedule|workflow|holiday|risk|riskaction|decision|change|meeting|governance|alert)\./.test(
    entry.action,
  );

export function createProjects({ engine, auth, audit, now = Date.now }) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const shared = { engine, assertCan, actorId, now };
  const repos = {
    projects: createProjectRepository(shared),
    resources: createResourceRepository(shared),
    customFields: createCustomFieldRepository(shared),
    audit: createAuditRepository({ engine, assertCan }),
  };
  const customFields = createCustomFieldService({ repository: repos.customFields, auth, audit });
  const service = createProjectService({ repos, customFields, auth, audit, engine, now });
  return { service, customFields, repos, sharedAuditSink: repos.audit.sink };
}
