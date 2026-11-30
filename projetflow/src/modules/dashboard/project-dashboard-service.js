/**
 * Tableau de bord d'un projet : synthèse des autres modules (météo, documents en attente de validation, communications
 * programmées, réunions à venir, décisions en attente, risques critiques, méthodes recommandées). Tout est CALCULÉ à la lecture
 * auprès des services (droits et visibilité appliqués), jamais stocké. Un module désactivé ou illisible est signalé dans
 * `unavailable` et sa section est omise.
 */
import { routeOf } from '../links/entity-link-model.js';
import { WEATHER_STALE_DAYS, day, daysBetween, isDocumentLate } from './dashboard-rules.js';

export function createProjectDashboardService({
  auth,
  now = Date.now,
  enabled = () => true,
  weather = null,
  documents = null,
  communication = null,
  governance = null,
  methodology = null,
}) {
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const open = (type, id, projectId) => routeOf({ type, id, projectId });

  return {
    async forProject(projectId, { limit = 5 } = {}) {
      auth.assertCan('projects.read');
      const unavailable = [];
      const CODE = {
        weather: 'weather',
        documents: 'documents',
        communications: 'communication',
        meetings: 'communication',
        decisions: 'governance',
        risks: 'governance',
        methodology: 'methodology',
      };
      const section = async (name, moduleService, task) => {
        const code = CODE[name];
        if (!moduleService || !enabled(code)) return null;
        try {
          return await task();
        } catch {
          unavailable.push(name);
          return null;
        }
      };
      const t = today();

      const [wx, docs, comms, meetings, decisions, risks, recommended] = await Promise.all([
        section('weather', weather, async () => {
          const current = await weather.weather.current(projectId);
          return current
            ? {
                id: current.id,
                period: current.period,
                globalStatus: current.globalStatus,
                state: current.state,
                keyMessage: current.keyMessage ?? '',
                stale: daysBetween(current.period.end, t) > WEATHER_STALE_DAYS,
                route: open('weather', current.id, projectId),
              }
            : { id: null, stale: true, route: { path: `/meteo/${projectId}`, focus: null } };
        }),
        section('documents', documents, async () => {
          const { items } = await documents.service.list({ filters: { projectIds: [projectId] } }, { page: 1, size: 1_000_000 });
          const waiting = items.filter((d) => ['to_validate', 'in_review'].includes(d.status));
          return {
            awaiting: waiting
              .sort((a, b) => day(a.updatedAt).localeCompare(day(b.updatedAt)))
              .slice(0, limit)
              .map((d) => ({
                id: d.id,
                label: d.title,
                status: d.status,
                date: day(d.updatedAt),
                route: open('document', d.id, projectId),
              })),
            awaitingCount: waiting.length,
            lateCount: items.filter((d) => isDocumentLate(d, t)).length,
            total: items.length,
          };
        }),
        section('communications', communication, async () => {
          const { items } = await communication.communications.list({ filters: { projectIds: [projectId] } }, { page: 1, size: 1_000_000 });
          const indicators = await communication.communications.indicators(projectId);
          return {
            scheduled: items
              .filter((c) => c.status === 'scheduled')
              .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''))
              .slice(0, limit)
              .map((c) => ({
                id: c.id,
                label: c.title,
                status: c.status,
                date: day(c.scheduledAt),
                route: open('communication', c.id, projectId),
              })),
            awaitingValidation: indicators.awaitingValidation,
            lateCount: indicators.late,
          };
        }),
        section('meetings', communication, async () =>
          (await communication.meetings.upcoming(projectId, limit)).map((m) => ({
            id: m.id,
            label: m.title,
            status: m.status,
            date: day(m.scheduledAt),
            route: open('meeting', m.id, projectId),
          })),
        ),
        section('decisions', governance, async () => {
          const pending = (await governance.decisions.list(projectId)).filter((d) => d.status === 'pending');
          return {
            count: pending.length,
            items: pending
              .sort((a, b) => day(a.createdAt).localeCompare(day(b.createdAt)))
              .slice(0, limit)
              .map((d) => ({
                id: d.id,
                label: d.subject,
                status: d.status,
                date: day(d.dueDate ?? d.createdAt),
                ageDays: daysBetween(day(d.createdAt), t),
                route: open('decision', d.id, projectId),
              })),
          };
        }),
        section('risks', governance, async () => {
          const { open: alerts } = await governance.alerts.list();
          const critical = new Set(alerts.filter((a) => a.type === 'risk.critical' && a.projectId === projectId).map((a) => a.objectId));
          const found = (await governance.risks.list(projectId, { includeClosed: false })).filter((r) => critical.has(r.id));
          return {
            count: found.length,
            items: found
              .sort((a, b) => b.criticality - a.criticality)
              .slice(0, limit)
              .map((r) => ({
                id: r.id,
                label: r.title,
                status: r.status,
                criticality: r.criticality,
                date: day(r.reviewDate ?? r.createdAt),
                route: open('risk', r.id, projectId),
              })),
          };
        }),
        section('methodology', methodology, async () =>
          (await methodology.recommendations.forProject(projectId, { limit })).items.map((i) => ({
            id: i.id,
            label: i.title,
            code: i.code,
            reason: i.reasons[0] ?? '',
            route: { path: `/methodes/${i.id}`, focus: null },
          })),
        ),
      ]);
      return {
        projectId,
        today: t,
        weather: wx,
        documents: docs,
        communications: comms,
        meetings,
        decisions,
        risks,
        recommended,
        unavailable,
      };
    },
  };
}
