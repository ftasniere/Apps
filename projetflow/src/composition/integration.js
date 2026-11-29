/**
 * Racine de composition de l'intégration : branche chaque module comme SOURCE de liens (lecture seule, projets visibles du profil)
 * et assemble le service de liens. Seul endroit qui lit les dépôts des modules pour distinguer « supprimé » de « inexistant ».
 */
import { createEntityLinkService } from '../modules/links/entity-link-service.js';
import { canSeeCard } from '../modules/methodology/methodology-model.js';

const frDate = (value) => (value ? String(value).slice(0, 10) : null);

export function createIntegration({
  auth,
  projectService,
  planning,
  governance,
  documents = null,
  communication = null,
  weather = null,
  methodology = null,
}) {
  const visibleIds = async () =>
    new Set((await projectService.list({ includeArchived: true }, { page: 1, size: 1_000_000 })).items.map((p) => p.id));
  const mine = (rows, projectId, ids) => rows.filter((r) => r.projectId === projectId && ids.has(r.projectId));
  const row = (r, label, extra = {}) => ({ id: r.id, label, projectId: r.projectId, deleted: Boolean(r.deletedAt), raw: r, ...extra });

  const sources = {
    project: {
      global: true,
      async load() {
        const { items } = await projectService.list({ includeArchived: true }, { page: 1, size: 1_000_000 });
        return items.map((p) => ({
          id: p.id,
          label: `${p.code} — ${p.name}`,
          projectId: p.id,
          status: p.status,
          phase: p.phase,
          date: frDate(p.plannedEnd),
          deleted: Boolean(p.deletedAt),
          raw: p,
        }));
      },
    },
    task: {
      async load(projectId) {
        const ids = await visibleIds();
        const { tasks } = await planning.repos.tasks.snapshot();
        return mine(tasks, projectId, ids)
          .filter((t) => t.kind !== 'phase')
          .map((t) => row(t, t.name, { status: t.status, date: frDate(t.end ?? t.start) }));
      },
    },
    milestone: {
      async load(projectId) {
        const ids = await visibleIds();
        const { milestones } = await planning.repos.tasks.snapshot();
        return mine(milestones, projectId, ids).map((m) => row(m, m.name, { status: m.status, date: frDate(m.date) }));
      },
    },
    risk: {
      async load(projectId) {
        const ids = await visibleIds();
        const { risks } = await governance.repos.risks.snapshot();
        return mine(risks, projectId, ids).map((r) => row(r, r.title, { status: r.status, date: frDate(r.reviewDate ?? r.createdAt) }));
      },
    },
    decision: {
      async load(projectId) {
        const ids = await visibleIds();
        const { decisions } = await governance.repos.decisions.snapshot();
        return mine(decisions, projectId, ids).map((d) =>
          row(d, d.subject, { status: d.status, date: frDate(d.decidedAt ?? d.dueDate ?? d.createdAt) }),
        );
      },
    },
    change: {
      async load(projectId) {
        const ids = await visibleIds();
        const { changeRequests } = await governance.repos.decisions.snapshot();
        return mine(changeRequests, projectId, ids).map((c) => row(c, c.title, { status: c.status, date: frDate(c.requestedAt) }));
      },
    },
    committee: {
      async load(projectId) {
        const ids = await visibleIds();
        const { meetings } = await governance.repos.decisions.snapshot();
        return mine(meetings, projectId, ids).map((m) => row(m, m.title, { status: m.status, date: frDate(m.date) }));
      },
    },
  };
  if (documents)
    sources.document = {
      async load(projectId) {
        const ids = await visibleIds();
        const { documents: all } = await documents.repo.snapshot();
        const { items } = await documents.service.list({ filters: { projectIds: [projectId] } }, { page: 1, size: 1_000_000 });
        const allowed = new Set(items.map((d) => d.id));
        return mine(all, projectId, ids).map((d) =>
          allowed.has(d.id) || d.deletedAt
            ? row(d, d.title, { status: d.status, phase: d.phase, date: frDate(d.updatedAt) })
            : row(d, 'Document non autorisé', { status: null, restricted: true }),
        );
      },
    };
  if (communication) {
    sources.communication = {
      async load(projectId) {
        const ids = await visibleIds();
        const { communications } = await communication.repos.communication.snapshot();
        return mine(communications, projectId, ids).map((c) =>
          row(c, c.title, { status: c.status, date: frDate(c.scheduledAt ?? c.sentAt ?? c.createdAt) }),
        );
      },
    };
    sources.meeting = {
      async load(projectId) {
        const ids = await visibleIds();
        const { meetings } = await communication.repos.meetings.snapshot();
        return mine(meetings, projectId, ids).map((m) => row(m, m.title, { status: m.status, date: frDate(m.scheduledAt) }));
      },
    };
  }
  if (weather)
    sources.weather = {
      async load(projectId) {
        const ids = await visibleIds();
        const { weathers } = await weather.repos.weather.snapshot();
        return mine(weathers, projectId, ids).map((w) =>
          row(w, `Météo ${w.period?.label ?? ''}`.trim(), { status: w.globalStatus ?? w.state, date: frDate(w.period?.end) }),
        );
      },
    };
  if (methodology)
    sources.methodology = {
      global: true,
      async load() {
        const role = auth.state().profile;
        const { cards } = await methodology.repos.cards.snapshot();
        return cards
          .filter((c) => canSeeCard(c, role))
          .map((c) => ({
            id: c.id,
            label: c.title,
            projectId: null,
            status: c.status,
            phase: c.phase,
            date: frDate(c.updatedAt),
            deleted: Boolean(c.deletedAt),
            raw: c,
          }));
      },
    };

  const repairers = {};
  if (documents) repairers.document = (id, link) => documents.links.unlink(id, link);
  if (communication) repairers.communication = (id, link) => communication.communications.unlink(id, link);

  return createEntityLinkService({
    auth,
    projectService,
    sources,
    recommendations: methodology?.recommendations ?? null,
    repairers,
  });
}
