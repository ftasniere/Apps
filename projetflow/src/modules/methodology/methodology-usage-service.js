/**
 * Suivi d'utilisation : les créations depuis une fiche (tâche, risque, décision, document) et les liens sont comptés dans la
 * fiche (partagé, écrit par la personne qui agit) ; les CONSULTATIONS restent locales au poste (voir methodology-prefs) :
 * une lecture n'écrit jamais dans OneDrive. Le tableau de bord combine les deux.
 */
import { LIMITS, OBJECT_KINDS, canSeeCard, labelOf } from './methodology-model.js';
import { invalid } from './methodology-context.js';

const STAT_KEY = { task: 'tasks', risk: 'risks', decision: 'decisions', document: 'documents', link: 'links' };

export function createMethodologyUsageService(ctx, { repo, service }) {
  const { auth, me } = ctx;
  return {
    /** Enregistre une utilisation : compteur de la fiche et lien vers l'objet créé (projet, libellé). */
    async record(cardId, kind, { objectId = null, projectId = null, label = '' } = {}) {
      auth.assertCan('methodology.use');
      if (!STAT_KEY[kind]) throw invalid({ kind: 'Type d’utilisation inconnu.' }, '');
      await service.load(cardId);
      const who = me();
      const { after } = await ctx.mutate(
        repo,
        'cards',
        cardId,
        (card, { stamp }) => {
          const stats = { duplications: 0, tasks: 0, risks: 0, decisions: 0, documents: 0, links: 0, ...(card.usageStats ?? {}) };
          stats[STAT_KEY[kind]] += 1;
          const linkedObjects =
            objectId && OBJECT_KINDS.some((k) => k.code === kind)
              ? [
                  ...(card.linkedObjects ?? []),
                  { kind, id: objectId, projectId, label: String(label).slice(0, 160), at: stamp, byId: who.id },
                ].slice(-LIMITS.usageLinks)
              : card.linkedObjects;
          return { ...card, usageStats: stats, linkedObjects };
        },
        { permission: 'methodology.use', action: 'methodology.use' },
      );
      await ctx.log('methodology.use', after, { objectType: 'methodology', newValue: { kind, objectId, projectId } });
      return after.usageStats;
    },

    /** Tableau de bord : répartition, fiches les plus utilisées, jamais utilisées, à revoir, récentes ; consultations locales fournies par l'appelant. */
    async dashboard({ localViews = {} } = {}) {
      auth.assertCan('methodology.read');
      const { cards } = await repo.snapshot();
      const role = me().role;
      const today = ctx.today();
      const mine = cards.filter((c) => canSeeCard(c, role) && !c.deletedAt);
      const total = (c) => Object.values(c.usageStats ?? {}).reduce((a, b) => a + b, 0);
      const count = (key) => mine.reduce((acc, c) => ({ ...acc, [c[key]]: (acc[c[key]] ?? 0) + 1 }), {});
      const published = mine.filter((c) => c.status === 'published');
      const sum = (key) => mine.reduce((a, c) => a + (c.usageStats?.[key] ?? 0), 0);
      return {
        totals: {
          cards: mine.length,
          published: published.length,
          drafts: mine.filter((c) => c.status === 'draft').length,
          inReview: mine.filter((c) => ['in_review', 'to_validate', 'validated'].includes(c.status)).length,
          obsolete: mine.filter((c) => c.status === 'obsolete').length,
        },
        byStatus: count('status'),
        byCategory: count('category'),
        byPhase: count('phase'),
        usage: {
          duplications: sum('duplications'),
          tasks: sum('tasks'),
          risks: sum('risks'),
          decisions: sum('decisions'),
          documents: sum('documents'),
          links: sum('links'),
        },
        mostUsed: [...published]
          .sort((a, b) => total(b) + (localViews[b.id] ?? 0) - (total(a) + (localViews[a.id] ?? 0)))
          .slice(0, 5)
          .map((c) => ({ id: c.id, code: c.code, title: c.title, uses: total(c), views: localViews[c.id] ?? 0 })),
        neverUsed: published
          .filter((c) => total(c) === 0 && !localViews[c.id])
          .slice(0, 10)
          .map((c) => ({ id: c.id, code: c.code, title: c.title })),
        reviewDue: mine
          .filter((c) => c.reviewDueAt && c.reviewDueAt < today && ['published', 'validated'].includes(c.status))
          .map((c) => ({ id: c.id, code: c.code, title: c.title, reviewDueAt: c.reviewDueAt })),
        recent: [...mine]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, 5)
          .map((c) => ({ id: c.id, code: c.code, title: c.title, status: c.status, updatedAt: c.updatedAt })),
      };
    },
    kindLabel: (kind) => labelOf(OBJECT_KINDS, kind),
  };
}
