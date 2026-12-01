/**
 * Tableau de bord du portefeuille (volet « autres modules ») : météo consolidée, projets rouges et orange, risques critiques,
 * décisions en attente, documents et communications en retard. Calculé à la lecture sur les projets VISIBLES (ou sur `projectIds`,
 * pour suivre les filtres de l'écran) ; jamais stocké. Les sources sont celles de la recherche globale (droits déjà appliqués).
 */
import { isLate } from '../communication/communication-model.js';
import { routeOf } from '../links/entity-link-model.js';
import { ACTIVE_PROJECT_STATUSES, WEATHER_STALE_DAYS, day, daysBetween, isDocumentLate } from './dashboard-rules.js';

const rowsOf = async (source, ids) => {
  const rows = source.loadAll ? await source.loadAll() : await source.load();
  return rows.filter((r) => !r.deleted && ids.has(r.projectId));
};

export function createPortfolioDashboardService({ auth, now = Date.now, sources, governance = null }) {
  const today = () => new Date(now()).toISOString().slice(0, 10);

  return {
    /** @param {{ projectIds?: string[], limit?: number }} [options] */
    async overview({ projectIds = null, limit = 8 } = {}) {
      auth.assertCan('projects.read');
      const t = today();
      const unavailable = [];
      const projects = (await sources.project.load()).filter(
        (p) => !p.deleted && p.status !== 'archived' && (!projectIds || projectIds.includes(p.id)),
      );
      const ids = new Set(projects.map((p) => p.id));
      const labelOf = (id) => projects.find((p) => p.id === id)?.label ?? '—';
      const attempt = async (name, enabled, task) => {
        if (!enabled) return null;
        try {
          return await task();
        } catch (error) {
          if (error?.code !== 'E_MODULE_DISABLED') unavailable.push(name);
          return null;
        }
      };

      const weather = await attempt('weather', sources.weather, async () => {
        const latest = new Map();
        for (const w of await rowsOf(sources.weather, ids))
          if (!latest.get(w.projectId) || w.date > latest.get(w.projectId).date) latest.set(w.projectId, w);
        const counts = { green: 0, amber: 0, red: 0, none: 0 };
        const attention = [];
        for (const p of projects.filter((x) => ACTIVE_PROJECT_STATUSES.includes(x.status))) {
          const w = latest.get(p.id);
          const status = w?.raw.globalStatus;
          if (!w || !['green', 'amber', 'red'].includes(status)) counts.none += 1;
          else counts[status] += 1;
          if (['amber', 'red'].includes(status))
            attention.push({
              projectId: p.id,
              label: p.label,
              status,
              period: w.raw.period?.label ?? '',
              stale: daysBetween(w.date, t) > WEATHER_STALE_DAYS,
              route: routeOf({ type: 'weather', id: w.id, projectId: p.id }),
            });
        }
        attention.sort((a, b) => (a.status === b.status ? a.label.localeCompare(b.label, 'fr') : a.status === 'red' ? -1 : 1));
        return { counts, attention: attention.slice(0, limit), attentionCount: attention.length };
      });

      const risks = await attempt('risks', governance, async () => {
        const { open } = await governance.alerts.list();
        const critical = open.filter((a) => a.type === 'risk.critical' && ids.has(a.projectId));
        const rows = new Map((await rowsOf(sources.risk, ids)).map((r) => [r.id, r]));
        return {
          count: critical.length,
          items: critical
            .map((a) => ({
              id: a.objectId,
              label: rows.get(a.objectId)?.label ?? a.message,
              projectId: a.projectId,
              projectLabel: labelOf(a.projectId),
              criticality: Number(a.fingerprint),
              route: routeOf({ type: 'risk', id: a.objectId, projectId: a.projectId }),
            }))
            .sort((a, b) => b.criticality - a.criticality)
            .slice(0, limit),
        };
      });

      const decisions = await attempt('decisions', sources.decision, async () => {
        const pending = (await rowsOf(sources.decision, ids))
          .filter((d) => d.status === 'pending')
          .sort((a, b) => day(a.raw.createdAt).localeCompare(day(b.raw.createdAt)));
        return {
          count: pending.length,
          items: pending.slice(0, limit).map((d) => ({
            id: d.id,
            label: d.label,
            projectId: d.projectId,
            projectLabel: labelOf(d.projectId),
            ageDays: daysBetween(day(d.raw.createdAt), t),
            route: routeOf({ type: 'decision', id: d.id, projectId: d.projectId }),
          })),
        };
      });

      const documents = await attempt('documents', sources.document, async () => {
        const late = (await rowsOf(sources.document, ids)).filter((d) => isDocumentLate(d.raw, t));
        return {
          count: late.length,
          items: late.slice(0, limit).map((d) => ({
            id: d.id,
            label: d.label,
            projectId: d.projectId,
            projectLabel: labelOf(d.projectId),
            status: d.status,
            route: routeOf({ type: 'document', id: d.id, projectId: d.projectId }),
          })),
        };
      });

      const communications = await attempt('communications', sources.communication, async () => {
        const late = (await rowsOf(sources.communication, ids)).filter((c) => isLate(c.raw, t));
        return {
          count: late.length,
          items: late.slice(0, limit).map((c) => ({
            id: c.id,
            label: c.label,
            projectId: c.projectId,
            projectLabel: labelOf(c.projectId),
            date: day(c.raw.scheduledAt),
            route: routeOf({ type: 'communication', id: c.id, projectId: c.projectId }),
          })),
        };
      });

      return { today: t, projectCount: projects.length, weather, risks, decisions, documents, communications, unavailable };
    },
  };
}
