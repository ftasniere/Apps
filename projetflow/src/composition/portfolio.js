/** Racine de composition du portefeuille : dépôts → services (portefeuille, rapports, exports). Aucun accès direct à OneDrive. */
import { createPortfolioRepository } from '../data/repositories/portfolio-repository.js';
import { createReportRepository } from '../data/repositories/report-repository.js';
import { createPortfolioService } from '../modules/portfolio/portfolio-service.js';
import { createReportService } from '../modules/reports/report-service.js';
import { createExportService } from '../modules/reports/export-service.js';

/**
 * @param {{ projects: object, planning: object, governance: object, getOrg?: () => Promise<{ weekdays: number[] }> }} deps
 *   services déjà assemblés pour le même profil (mêmes droits)
 */
export function createPortfolio({ engine, auth, audit, projects, planning, governance, getOrg, now = Date.now }) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const shared = { engine, assertCan, actorId, now };
  const repos = { portfolio: createPortfolioRepository(shared), reports: createReportRepository(shared) };

  const listProjects = async () => (await projects.service.list({ includeArchived: true }, { page: 1, size: 100_000 })).items;
  /** Données sources du profil connecté : projets visibles, tâches, risques, décisions, référentiels (aucune copie conservée). */
  async function loadScope() {
    const [projectList, resources, taskData, riskData, decisionData, matrix, workflow, data, org] = await Promise.all([
      listProjects(),
      projects.service.listResources(),
      planning.repos.tasks.snapshot(),
      governance.repos.risks.snapshot(),
      governance.repos.decisions.snapshot(),
      governance.settings.get(),
      planning.settings.getWorkflow(),
      repos.portfolio.snapshot(),
      getOrg?.(),
    ]);
    const visible = new Set(projectList.map((p) => p.id));
    const mine = (list) => list.filter((x) => visible.has(x.projectId));
    return {
      projects: projectList,
      resources,
      tasks: mine(taskData.tasks),
      milestones: mine(taskData.milestones),
      risks: mine(riskData.risks),
      decisions: mine(decisionData.decisions),
      matrix,
      doneStatuses: new Set(workflow.filter((s) => s.category === 'done').map((s) => s.code)),
      capacityDays: (org?.weekdays?.length ?? 5) * 4,
      data,
      today: new Date(now()).toISOString().slice(0, 10),
    };
  }

  const portfolio = createPortfolioService({
    repo: repos.portfolio,
    listProjects,
    loadScope,
    getProject: projects.service.get,
    listResources: projects.service.listResources,
    auth,
    audit,
    now,
  });
  const reports = createReportService({ analyse: portfolio.analysis, describeScope: portfolio.describeScope, auth, audit, now });
  const exports = createExportService({ reports, auth, audit });
  return { portfolio, reports, exports, repos };
}
