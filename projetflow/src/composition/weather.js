/**
 * Racine de composition du module « Météo projet » : dépôts → contexte → services. Les données du projet (planning, risques,
 * décisions, communication, parties prenantes) sont LUES par les services existants : la météo ne les modifie jamais.
 */
import { createWeatherRepository } from '../data/repositories/weather-repository.js';
import {
  createPresentationTemplateRepository,
  createPresentationGenerationRepository,
} from '../data/repositories/presentation-template-repository.js';
import { createWeatherContext } from '../modules/weather/weather-context.js';
import { createWeatherService } from '../modules/weather/weather-service.js';
import { createWeatherHistoryService } from '../modules/weather/weather-history-service.js';
import { createPptxService } from '../modules/reports/pptx-service.js';
import { createPptxTemplateService } from '../modules/reports/pptx-template-service.js';
import { createPptxExportService } from '../modules/reports/pptx-export-service.js';

export function createWeather({
  engine,
  auth,
  audit,
  projectService,
  customFields,
  planning,
  governance,
  communication = null,
  documents = null,
  attachments = null,
  download = null,
  organization = null,
  loadLibrary,
  now = Date.now,
}) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const base = { engine, assertCan, actorId, now };
  const repos = {
    weather: createWeatherRepository(base),
    templates: createPresentationTemplateRepository(base),
    generations: createPresentationGenerationRepository(base),
  };
  const ctx = createWeatherContext({ auth, audit, projectService, notifications: null, now });

  /** Données réelles du projet pour les indicateurs (lecture seule ; un module désactivé ou en échec donne des valeurs neutres). */
  async function gather(projectId) {
    const soft = async (task, fallback) => {
      try {
        return await task();
      } catch {
        return fallback;
      }
    };
    const [project, plan, risks, decisions] = await Promise.all([
      projectService.get(projectId),
      soft(() => planning.service.load(projectId), { tasks: [], milestones: [] }),
      soft(() => governance.risks.list(projectId, { includeClosed: false }), []),
      soft(() => governance.decisions.list(projectId), []),
    ]);
    const [meetingActions, indicators, coverage, stakeholders] = communication
      ? await Promise.all([
          soft(() => communication.meetings.overdueActions(projectId), []),
          soft(() => communication.communications.indicators(projectId), null),
          soft(() => communication.communications.coverage(projectId), null),
          soft(() => communication.stakeholders.list(projectId), []),
        ])
      : [[], null, null, []];
    return {
      project,
      tasks: plan.tasks,
      milestones: plan.milestones,
      risks,
      decisions,
      meetingActions,
      communication: indicators
        ? { late: indicators.late, awaitingValidation: indicators.awaitingValidation, coverage: coverage?.rate ?? null }
        : undefined,
      stakeholders,
    };
  }
  const weather = createWeatherService(ctx, { repo: repos.weather, gather, customFields });
  const history = createWeatherHistoryService(ctx, { weather });
  /** Sources de la présentation (lecture seule) : projet, personnes, actions en retard, documents validés ou publiés. */
  async function sources(projectId) {
    const data = await gather(projectId);
    const today = ctx.today();
    const riskActions = data.risks.flatMap((r) =>
      (r.actions ?? [])
        .filter((a) => !['done', 'cancelled'].includes(a.status) && a.dueDate && a.dueDate < today)
        .map((a) => ({ title: a.title, ownerId: a.ownerId, dueDate: a.dueDate })),
    );
    const meetingActions = data.meetingActions.map((a) => ({ title: a.title, ownerId: a.ownerId, dueDate: a.dueDate }));
    let docs = [];
    if (documents) {
      try {
        const { items } = await documents.service.list(
          { filters: { projectIds: [projectId], statuses: ['validated', 'published'] } },
          { page: 1, size: 50 },
        );
        docs = items.map((d) => ({
          title: d.title,
          version: d.version,
          status: d.displayStatus === 'obsolete' ? 'Obsolète' : d.status === 'published' ? 'Publié' : 'Validé',
        }));
      } catch {
        docs = [];
      }
    }
    const resources = (await projectService.listResources()).map((r) => ({ id: r.id, displayName: r.displayName }));
    return { project: data.project, resources, overdueActions: [...riskActions, ...meetingActions], documents: docs };
  }
  const templates = createPptxTemplateService(ctx, { repo: repos.templates });
  const presentations = createPptxExportService(ctx, {
    weather,
    templates,
    generationRepo: repos.generations,
    pptx: createPptxService(loadLibrary ? { loadLibrary } : undefined),
    sources,
    attachments,
    download,
    organization,
  });
  return { repos, ctx, weather, history, templates, presentations, gather };
}
