/** Racine de composition du paramétrage : dépôt → services. Aucun accès direct à OneDrive. */
import { createSettingsRepository } from '../data/repositories/settings-repository.js';
import { createDomainRepository } from '../data/repositories/domain-repository.js';
import { createSettingsService } from '../modules/settings/settings-service.js';
import { createTemplateService } from '../modules/settings/template-service.js';

/**
 * @param {{ projects: object }} deps `projects` : résultat de `createProjects` (mêmes droits, mêmes services partagés :
 *   champs personnalisés, cycle de vie, notifications).
 */
export function createSettings({ engine, auth, audit, projects, planning, governance, now = Date.now }) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const shared = { engine, assertCan, actorId, now };
  const repos = { settings: createSettingsRepository(shared) };
  const settings = createSettingsService({ repo: repos.settings, auth, audit, now });
  const documents = createDomainRepository({
    ...shared,
    domain: 'documents',
    collections: ['documents'],
    writePermission: 'projects.update',
  });
  const templates = createTemplateService({
    repo: repos.settings,
    documents,
    settings,
    governanceSettings: governance.settings,
    planning: planning.service,
    risks: governance.risks,
    createProject: projects.service.create,
    updateProject: projects.service.update,
    getProject: projects.service.get,
    notifications: projects.notifications,
    auth,
    audit,
    now,
  });
  return {
    settings,
    templates,
    fields: projects.customFields,
    workflows: projects.lifecycle,
    notifications: projects.notifications,
    projects,
    repos,
  };
}
