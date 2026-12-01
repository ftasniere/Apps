/** Racine de composition du module planning : dépôts → services. Aucun accès direct à OneDrive. */
import { createTaskRepository } from '../data/repositories/task-repository.js';
import { createHolidayRepository, createWorkflowRepository } from '../data/repositories/planning-settings-repository.js';
import { createPlanningService } from '../modules/planning/task-service.js';
import { createPlanningSettingsService } from '../modules/planning/planning-settings-service.js';

export function createPlanning({ engine, auth, audit, projectService, customFields, getWeekdays, now = Date.now }) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const shared = { engine, assertCan, actorId, now };
  const repos = {
    tasks: createTaskRepository(shared),
    workflows: createWorkflowRepository(shared),
    holidays: createHolidayRepository(shared),
  };
  const settings = createPlanningSettingsService({
    workflows: repos.workflows,
    holidays: repos.holidays,
    taskRepository: repos.tasks,
    auth,
    audit,
  });
  const service = createPlanningService({
    repo: repos.tasks,
    getProject: projectService.get,
    listResources: projectService.listResources,
    settings,
    customFields,
    getWeekdays,
    auth,
    audit,
    now,
  });
  return { service, settings, repos };
}
