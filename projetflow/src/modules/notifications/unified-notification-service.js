/**
 * Notifications unifiées : agrège, pour la personne connectée, les événements de tous les modules (documents, communications,
 * réunions, actions, risques, décisions, météo, fiches méthode, événements internes, envois à confirmer). Les éléments calculés
 * sont relus à chaque ouverture (jamais stockés) ; leur identifiant contient une empreinte de l'état, donc un changement de
 * l'état (criticité, échéance) redevient « non lu ». « Lu », catégories masquées et journalisation sont locaux au poste.
 * Une source illisible (module désactivé, droit absent) est signalée dans `unavailable` sans bloquer les autres.
 */
import { filterItems, mergeItems, normalizeItem, sortItems, summarize } from '../../core/notification-center.js';
import { NOTIFICATION_CATEGORIES } from './notification-categories.js';

/** Catégories journalisées (une fois par empreinte) quand elles sont critiques. */
const LOGGED_SEVERITY = 'critical';

export function createUnifiedNotificationService({ auth, audit, prefs, collectors, markers = {} }) {
  const me = () => ({ id: auth.state().user?.id ?? null, role: auth.state().profile });

  async function gather() {
    const unavailable = [];
    const lists = [];
    for (const collector of collectors) {
      try {
        lists.push((await collector.collect()).map(normalizeItem));
      } catch {
        unavailable.push(collector.category);
      }
    }
    return { items: mergeItems(lists), unavailable };
  }

  return {
    categories: NOTIFICATION_CATEGORIES,

    /**
     * @param {{ categories?: string[], severities?: string[], projectId?: string, source?: string, unreadOnly?: boolean, text?: string, includeMuted?: boolean }} [filters]
     */
    async list({ includeMuted = false, ...filters } = {}) {
      auth.assertCan('projects.read');
      const [{ items, unavailable }, readIds, muted] = await Promise.all([gather(), prefs.readIds(), prefs.muted()]);
      const marked = items.map((i) => ({ ...i, read: i.read || readIds.has(i.id) }));
      const visible = includeMuted ? marked : marked.filter((i) => !muted.has(i.category));
      await logImportant(visible);
      const filtered = sortItems(filterItems(visible, filters));
      return { items: filtered, counts: summarize(visible), unavailable, muted: [...muted] };
    },

    /** Compteur de la cloche : non lus (hors catégories masquées). */
    async unreadCount() {
      const { counts } = await this.list();
      return { unread: counts.unread, critical: counts.critical };
    },

    /** Marque comme lues des notifications (local ; les événements internes le sont aussi dans leur fichier partagé, par personne). */
    async markRead(ids) {
      auth.assertCan('projects.read');
      const wanted = [...new Set(ids)];
      await prefs.markRead(wanted);
      if (markers.event)
        for (const id of wanted.filter((x) => x.startsWith('event:'))) await markers.event(id.slice('event:'.length)).catch(() => {});
      return wanted.length;
    },
    async markAllRead(filters = {}) {
      const { items } = await this.list({ ...filters, unreadOnly: true });
      return this.markRead(items.map((i) => i.id));
    },

    async preferences() {
      auth.assertCan('projects.read');
      const muted = await prefs.muted();
      return NOTIFICATION_CATEGORIES.map((c) => ({ ...c, enabled: !muted.has(c.code) }));
    },
    async setMuted(categories) {
      auth.assertCan('projects.read');
      const known = new Set(NOTIFICATION_CATEGORIES.map((c) => c.code));
      await prefs.setMuted(categories.filter((c) => known.has(c)));
    },
  };

  /** Journalise (une fois par empreinte et par personne) les notifications critiques non masquées. */
  async function logImportant(items) {
    const logged = await prefs.loggedIds();
    const fresh = items.filter((i) => i.severity === LOGGED_SEVERITY && !logged.has(i.id));
    if (!fresh.length) return;
    for (const item of fresh)
      await audit.record({
        action: 'notification.important',
        actorId: me().id,
        objectType: 'notification',
        objectId: item.id,
        projectId: item.projectId ?? undefined,
        newValue: { category: item.category, title: item.title },
      });
    await prefs.markLogged(fresh.map((i) => i.id));
  }
}
