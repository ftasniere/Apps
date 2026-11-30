/**
 * Collecteurs de notifications : un par catégorie, chacun lit les SERVICES des modules (droits et visibilité déjà appliqués) et
 * produit des éléments `{ id, category, severity, title, message, projectId, entity, route, date, fingerprint }`. L'identifiant
 * embarque une empreinte de l'état : un changement (criticité, échéance, statut) redevient « non lu ». Rien n'est stocké ici.
 */
import { routeOf } from '../links/entity-link-model.js';
import { EVENTS } from '../settings/notifications-service.js';
import { ACTIVE_PROJECT_STATUSES, PREPARE_DAYS, WEATHER_STALE_DAYS, day, daysBetween } from '../dashboard/dashboard-rules.js';

const quote = (title) => `« ${title} »`;

const ALERT_CATEGORY = {
  'risk.critical': ['risk_critical', 'Risque critique'],
  'decision.pending': ['decision_pending', 'Décision en attente'],
  'decision.deferred': ['decision_pending', 'Décision reportée'],
  'action.overdue': ['action_late', 'Action en retard'],
};
const ALERT_SEVERITY = { critical: 'critical', warning: 'warning' };

export function createCollectors({
  auth,
  now = Date.now,
  enabled = () => true,
  governance,
  documents = null,
  communication = null,
  methodology = null,
  sources = {},
  eventNotifications = null,
  deliveryNotifications = null,
}) {
  const role = () => auth.state().profile;
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const managing = () => role() === 'manager' || role() === 'admin';
  const at = (type, id, projectId) => ({ entity: { type, id }, route: routeOf({ type, id, projectId }) });
  const out = [];

  out.push({
    category: 'project_alert',
    async collect() {
      const { open } = await governance.alerts.list();
      return open.map((a) => {
        const [category, title] = ALERT_CATEGORY[a.type] ?? ['project_alert', 'Alerte de projet'];
        const entityType = a.type.startsWith('risk') ? 'risk' : a.type.startsWith('decision') ? 'decision' : a.riskId ? 'risk' : 'project';
        const entityId = a.riskId ?? (entityType === 'project' ? a.projectId : a.objectId);
        return {
          id: `${category}:${a.key}:${a.fingerprint}`,
          category,
          severity: ALERT_SEVERITY[a.severity] ?? 'info',
          title,
          message: a.message,
          projectId: a.projectId,
          date: today(),
          fingerprint: a.fingerprint,
          ...at(entityType, entityId, a.projectId),
        };
      });
    },
  });

  if (documents)
    out.push({
      category: 'document_validation',
      async collect() {
        if (!managing() || !enabled('documents')) return [];
        const { items } = await documents.service.list({ filters: { statuses: ['to_validate', 'validated'] } }, { page: 1, size: 200 });
        return items.map((d) => ({
          id: `document_validation:${d.id}:${d.status}:${d.updatedAt}`,
          category: 'document_validation',
          severity: 'warning',
          title: d.status === 'to_validate' ? 'Document à valider' : 'Document à publier',
          message: `${quote(d.title)} ${d.status === 'to_validate' ? 'attend une décision de validation' : 'est validé et peut être publié'}.`,
          projectId: d.projectId,
          date: day(d.updatedAt),
          ...at('document', d.id, d.projectId),
        }));
      },
    });

  if (communication) {
    out.push({
      category: 'communication_validation',
      async collect() {
        if (!managing() || !enabled('communication')) return [];
        const { items } = await communication.communications.list(
          { filters: { statuses: ['in_review', 'validated', 'scheduled'] } },
          { page: 1, size: 200 },
        );
        return items
          .filter((c) => c.status !== 'scheduled' || day(c.scheduledAt) <= today())
          .map((c) => ({
            id: `communication_validation:${c.id}:${c.status}:${c.updatedAt}`,
            category: 'communication_validation',
            severity: 'warning',
            title: c.status === 'in_review' ? 'Communication à valider' : 'Communication à diffuser',
            message: `${quote(c.title)} ${c.status === 'in_review' ? 'attend une validation' : 'est prête à être diffusée'}.`,
            projectId: c.projectId,
            date: day(c.updatedAt),
            ...at('communication', c.id, c.projectId),
          }));
      },
    });
    out.push({
      category: 'meeting_prepare',
      async collect() {
        if (!enabled('communication')) return [];
        const upcoming = await communication.meetings.upcoming(null, 50);
        return upcoming
          .filter((m) => daysBetween(today(), m.scheduledAt) <= PREPARE_DAYS)
          .map((m) => ({
            id: `meeting_prepare:${m.id}:${m.scheduledAt}`,
            category: 'meeting_prepare',
            severity: daysBetween(today(), m.scheduledAt) <= 2 ? 'warning' : 'info',
            title: 'Réunion à préparer',
            message: `${quote(m.title)} le ${day(m.scheduledAt).split('-').reverse().join('/')}.`,
            projectId: m.projectId,
            date: day(m.scheduledAt),
            ...at('meeting', m.id, m.projectId),
          }));
      },
    });
    out.push({
      category: 'action_late',
      async collect() {
        if (!enabled('communication')) return [];
        const late = await communication.meetings.overdueActions();
        return late.map((a) => ({
          id: `action_late:meeting:${a.meetingId}/${a.id}:${a.dueDate}`,
          category: 'action_late',
          severity: 'warning',
          title: 'Action de réunion en retard',
          message: `Action ${quote(a.title)} (réunion ${quote(a.meetingTitle)}) : échéance ${a.dueDate}.`,
          projectId: a.projectId,
          date: a.dueDate,
          ...at('meeting', a.meetingId, a.projectId),
        }));
      },
    });
  }

  if (sources.weather && sources.project)
    out.push({
      category: 'weather_update',
      async collect() {
        if (!managing() || !enabled('weather')) return [];
        const [projects, rows] = await Promise.all([sources.project.load(), sources.weather.loadAll()]);
        const latest = new Map();
        for (const w of rows.filter((r) => !r.deleted))
          if (!latest.get(w.projectId) || w.date > latest.get(w.projectId)) latest.set(w.projectId, w.date);
        return projects
          .filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status) && !p.deleted)
          .filter((p) => !latest.has(p.id) || daysBetween(latest.get(p.id), today()) > WEATHER_STALE_DAYS)
          .map((p) => ({
            id: `weather_update:${p.id}:${latest.get(p.id) ?? 'aucune'}`,
            category: 'weather_update',
            severity: 'info',
            title: 'Météo à mettre à jour',
            message: latest.has(p.id)
              ? `${p.label} : dernière météo arrêtée au ${latest.get(p.id).split('-').reverse().join('/')}.`
              : `${p.label} : aucune météo.`,
            projectId: p.id,
            date: latest.get(p.id) ?? today(),
            ...at('project', p.id, p.id),
            route: { path: `/meteo/${p.id}`, focus: null },
          }));
      },
    });

  if (methodology)
    out.push({
      category: 'methodology_review',
      async collect() {
        if (!managing() || !enabled('methodology')) return [];
        const { reviewDue } = await methodology.usage.dashboard();
        return reviewDue.map((c) => ({
          id: `methodology_review:${c.id}:${c.reviewDueAt}`,
          category: 'methodology_review',
          severity: 'info',
          title: 'Fiche méthode à revoir',
          message: `${quote(c.title)} : revue prévue le ${c.reviewDueAt.split('-').reverse().join('/')}.`,
          date: c.reviewDueAt,
          ...at('methodology', c.id, null),
        }));
      },
    });

  if (eventNotifications)
    out.push({
      category: 'event',
      async collect() {
        return (await eventNotifications.listForCurrentUser()).map((n) => ({
          id: `event:${n.id}`,
          source: 'event',
          category: 'event',
          severity: 'info',
          title: EVENTS.find((e) => e.code === n.event)?.label ?? 'Notification',
          message: n.message ?? '',
          projectId: n.projectId ?? null,
          date: day(n.at),
          read: n.read,
          route: n.projectId ? routeOf({ type: 'project', id: n.projectId, projectId: n.projectId }) : null,
          entity: n.projectId ? { type: 'project', id: n.projectId } : null,
        }));
      },
    });

  if (deliveryNotifications)
    out.push({
      category: 'delivery',
      async collect() {
        if (!managing()) return [];
        return (await deliveryNotifications.list({ status: 'to_send' })).map((n) => ({
          id: `delivery:${n.id}`,
          source: 'delivery',
          category: 'delivery',
          severity: 'warning',
          title: n.title ?? 'Envoi à confirmer',
          message: n.message ?? '',
          projectId: n.projectId ?? null,
          date: day(n.createdAt),
          route: { path: '/communication/diffusions', focus: null },
          entity: null,
        }));
      },
    });

  return out;
}
