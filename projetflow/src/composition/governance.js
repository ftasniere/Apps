/** Racine de composition de la gouvernance : dépôts → services. Aucun accès direct à OneDrive. */
import { createRiskRepository } from '../data/repositories/risk-repository.js';
import { createDecisionRepository } from '../data/repositories/decision-repository.js';
import { createGovernanceSettingsRepository } from '../data/repositories/governance-settings-repository.js';
import { createDomainRepository } from '../data/repositories/domain-repository.js';
import { createGovernanceSettingsService } from '../modules/governance/governance-settings-service.js';
import { createRiskService } from '../modules/governance/risk-service.js';
import { createDecisionService } from '../modules/governance/decision-service.js';
import { createChangeRequestService } from '../modules/governance/change-request-service.js';
import { createSteeringCommitteeService } from '../modules/governance/steering-committee-service.js';
import { GOVERNANCE_PREFIXES } from '../modules/governance/audit-families.js';
import { createAlertService } from '../modules/governance/alert-service.js';

export function createGovernance({ engine, auth, audit, projectService, auditRepo, customFields, getThresholds, now = Date.now }) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const shared = { engine, assertCan, actorId, now };
  const repos = {
    risks: createRiskRepository(shared),
    decisions: createDecisionRepository(shared),
    tasks: createDomainRepository({ ...shared, domain: 'tasks', collections: ['tasks'], writePermission: 'tasks.manage' }),
    settings: createGovernanceSettingsRepository(shared),
  };
  const common = { getProject: projectService.get, listResources: projectService.listResources, customFields, auth, audit, now };
  const settings = createGovernanceSettingsService({ repo: repos.settings, riskRepo: repos.risks, auth, audit });
  const risks = createRiskService({ repo: repos.risks, settings, ...common });
  const decisions = createDecisionService({ repo: repos.decisions, ...common });
  const changes = createChangeRequestService({ repo: repos.decisions, ...common });
  const meetings = createSteeringCommitteeService({ repo: repos.decisions, ...common });
  const listProjects = async () => (await projectService.list({}, { page: 1, size: 100_000 })).items;
  const alerts = createAlertService({
    listProjects,
    readGovernance: async () => {
      const [r, d, t] = await Promise.all([repos.risks.snapshot(), repos.decisions.snapshot(), repos.tasks.snapshot()]);
      return { risks: r.risks, decisions: d.decisions, changeRequests: d.changeRequests, alertAcks: d.alertAcks, tasks: t.tasks };
    },
    ackRepo: repos.decisions,
    settings,
    getThresholds,
    auth,
    audit,
    now,
  });
  /** Journal de gouvernance d'un projet (droit `audit.read`). */
  const history = (projectId) => auditRepo.listForProject(projectId, { prefixes: GOVERNANCE_PREFIXES });
  return {
    settings,
    risks,
    decisions,
    changes,
    meetings,
    alerts,
    history,
    listProjects,
    getProject: projectService.get,
    listResources: projectService.listResources,
    repos,
  };
}
