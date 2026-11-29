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

export function createWeather({
  engine,
  auth,
  audit,
  projectService,
  customFields,
  planning,
  governance,
  communication = null,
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
  return { repos, ctx, weather, history, gather };
}
