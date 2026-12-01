/**
 * Racine de composition de l'intégration : branche chaque module comme SOURCE de liens (lecture seule, projets visibles du profil)
 * et assemble le service de liens. Seul endroit qui lit les dépôts des modules pour distinguer « supprimé » de « inexistant ».
 */
import { createEntityLinkService } from '../modules/links/entity-link-service.js';
import { AppError } from '../core/errors.js';
import { canSeeCard, blocksToText } from '../modules/methodology/methodology-model.js';
import { createUnifiedNotificationService } from '../modules/notifications/unified-notification-service.js';
import { createNotificationPrefs } from '../modules/notifications/notification-prefs.js';
import { createCollectors } from '../modules/notifications/notification-collectors.js';
import { createProjectDashboardService } from '../modules/dashboard/project-dashboard-service.js';
import { createPortfolioDashboardService } from '../modules/dashboard/portfolio-dashboard-service.js';
import { createGlobalSearchService } from '../modules/search/global-search-service.js';

const frDate = (value) => (value ? String(value).slice(0, 10) : null);

export function createIntegration({
  auth,
  audit = null,
  kv = null,
  eventNotifications = null,
  now = Date.now,
  enabled = () => true,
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
  const row = (r, label, extra = {}) => ({ id: r.id, label, projectId: r.projectId, deleted: Boolean(r.deletedAt), raw: r, ...extra });
  const join = (...parts) => parts.flat().filter(Boolean).join(' ');
  /**
   * Source d'un type d'objet de projet : `read()` donne les enregistrements bruts (supprimés inclus), `map` les résume, `fields`
   * donne le texte indexé par la recherche globale (relu à chaque recherche, mis en cache par enregistrement).
   */
  const scoped = (read, map, fields) => ({
    async load(projectId) {
      const ids = await visibleIds();
      return (await read()).filter((r) => r.projectId === projectId && ids.has(r.projectId)).map(map);
    },
    async loadAll() {
      const ids = await visibleIds();
      return (await read()).filter((r) => ids.has(r.projectId)).map(map);
    },
    fields,
  });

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
      fields: (p) => ({ title: p.name, code: p.code, body: join(p.description, p.scope, p.objectives) }),
    },
    task: scoped(
      async () => (await planning.repos.tasks.snapshot()).tasks.filter((t) => t.kind !== 'phase'),
      (t) => row(t, t.name, { status: t.status, date: frDate(t.end ?? t.start) }),
      (t) => ({ title: t.name, tags: join(t.labels), body: t.description }),
    ),
    milestone: scoped(
      async () => (await planning.repos.tasks.snapshot()).milestones,
      (m) => row(m, m.name, { status: m.status, date: frDate(m.date) }),
      (m) => ({ title: m.name, body: m.description }),
    ),
    risk: scoped(
      async () => (await governance.repos.risks.snapshot()).risks,
      (r) => row(r, r.title, { status: r.status, date: frDate(r.reviewDate ?? r.createdAt) }),
      (r) => ({ title: r.title, tags: r.category, body: join(r.description, r.response) }),
    ),
    decision: scoped(
      async () => (await governance.repos.decisions.snapshot()).decisions,
      (d) => row(d, d.subject, { status: d.status, date: frDate(d.decidedAt ?? d.dueDate ?? d.createdAt) }),
      (d) => ({ title: d.subject, body: join(d.context, d.outcome) }),
    ),
    change: scoped(
      async () => (await governance.repos.decisions.snapshot()).changeRequests,
      (c) => row(c, c.title, { status: c.status, date: frDate(c.requestedAt) }),
      (c) => ({ title: c.title, body: c.description }),
    ),
    committee: scoped(
      async () => (await governance.repos.decisions.snapshot()).meetings,
      (m) => row(m, m.title, { status: m.status, date: frDate(m.date) }),
      (m) => ({ title: m.title }),
    ),
  };
  if (documents)
    sources.document = {
      async load(projectId) {
        const ids = await visibleIds();
        const { documents: all } = await documents.repo.snapshot();
        const { items } = await documents.service.list({ filters: { projectIds: [projectId] } }, { page: 1, size: 1_000_000 });
        const allowed = new Set(items.map((d) => d.id));
        return all
          .filter((d) => d.projectId === projectId && ids.has(d.projectId))
          .map((d) =>
            allowed.has(d.id) || d.deletedAt
              ? row(d, d.title, { status: d.status, phase: d.phase, date: frDate(d.updatedAt) })
              : row(d, 'Document non autorisé', { status: null, restricted: true }),
          );
      },
      /** Recherche : seuls les documents que le profil a le droit de lire (confidentialité comprise). */
      async loadAll() {
        const ids = await visibleIds();
        const { documents: all } = await documents.repo.snapshot();
        const { items } = await documents.service.list({}, { page: 1, size: 1_000_000 });
        const allowed = new Set(items.map((d) => d.id));
        return all
          .filter((d) => ids.has(d.projectId) && allowed.has(d.id))
          .map((d) => row(d, d.title, { status: d.status, phase: d.phase, date: frDate(d.updatedAt) }));
      },
      fields: (d) => ({
        title: d.title,
        code: d.code ?? d.reference,
        tags: join(d.tags, d.keywords),
        body: join(d.description, d.indexedText),
      }),
    };
  if (communication) {
    sources.communication = scoped(
      async () => (await communication.repos.communication.snapshot()).communications,
      (c) => row(c, c.title, { status: c.status, date: frDate(c.scheduledAt ?? c.sentAt ?? c.createdAt) }),
      (c) => ({ title: c.title, tags: c.audience, body: c.content }),
    );
    sources.meeting = scoped(
      async () => (await communication.repos.meetings.snapshot()).meetings,
      (m) => row(m, m.title, { status: m.status, date: frDate(m.scheduledAt) }),
      (m) => ({
        title: m.title,
        tags: m.location,
        body: join(
          (m.agenda ?? []).map((a) => a.title),
          (m.topics ?? []).map((t) => t.title ?? t.text),
          (m.decisions ?? []).map((d) => d.subject),
        ),
      }),
    );
  }
  if (weather)
    sources.weather = scoped(
      async () => (await weather.repos.weather.snapshot()).weathers,
      (w) => row(w, `Météo ${w.period?.label ?? ''}`.trim(), { status: w.globalStatus ?? w.state, date: frDate(w.period?.end) }),
      (w) => ({ title: `Météo ${w.period?.label ?? ''}`, body: w.keyMessage }),
    );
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
      fields: (c) => ({
        title: c.title,
        code: c.code,
        tags: join(c.keywords, c.tags),
        summary: c.shortDescription,
        body: join(
          c.objectives,
          (c.steps ?? []).map((s) => `${s.title} ${s.description ?? ''}`),
          blocksToText(c.longDescription),
        ),
      }),
    };

  /** Un module désactivé par l'Administrateur n'alimente ni la recherche, ni les liens, ni les tableaux de bord. */
  const MODULE_OF = {
    document: 'documents',
    communication: 'communication',
    meeting: 'communication',
    weather: 'weather',
    methodology: 'methodology',
  };
  for (const [type, code] of Object.entries(MODULE_OF)) {
    const source = sources[type];
    if (!source) continue;
    for (const fn of ['load', 'loadAll'])
      if (source[fn]) {
        const original = source[fn];
        source[fn] = async (...args) => {
          if (!enabled(code)) throw new AppError('E_MODULE_DISABLED', 'Ce module est désactivé.');
          return original(...args);
        };
      }
  }

  const repairers = {};
  if (documents) repairers.document = (id, link) => documents.links.unlink(id, link);
  if (communication) repairers.communication = (id, link) => communication.communications.unlink(id, link);

  return {
    entityLinks: createEntityLinkService({
      auth,
      projectService,
      sources,
      recommendations: methodology?.recommendations ?? null,
      repairers,
    }),
    search: createGlobalSearchService({ auth, sources }),
    projectDashboard: createProjectDashboardService({ auth, now, enabled, weather, documents, communication, governance, methodology }),
    portfolioDashboard: createPortfolioDashboardService({ auth, now, sources, governance }),
    notifications: createUnifiedNotificationService({
      auth,
      audit,
      prefs: createNotificationPrefs({ kv, auth }),
      collectors: createCollectors({
        auth,
        now,
        enabled,
        governance,
        documents,
        communication,
        methodology,
        sources,
        eventNotifications,
        deliveryNotifications: communication?.notificationCenter ?? null,
      }),
      markers: { event: (id) => eventNotifications?.markRead(id) },
    }),
  };
}
