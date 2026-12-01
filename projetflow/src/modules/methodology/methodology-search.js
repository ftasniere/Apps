/**
 * Recherche des fiches méthode : plein texte pondéré (sans accent ni casse) avec opérateurs simples, filtres, tri, pagination,
 * suggestions. Fonctions PURES, sur des fiches déjà autorisées pour la personne.
 * Syntaxe : plusieurs mots = ET ; `OU` ; `-mot` ou `SAUF mot` (exclusion) ; « phrase exacte » entre guillemets.
 */
import { normalizeText } from '../../core/text.js';
import { parseQuery, scoreFields } from '../../core/global-search.js';
import { contentText } from './methodology-model.js';

const WEIGHTS = { title: 8, code: 6, keywords: 5, tags: 5, objectives: 4, references: 4, short: 3, structure: 2, content: 1 };

export { parseQuery };

/** Champs normalisés d'une fiche (calculés une fois par recherche). */
export function indexOf(card) {
  return {
    title: normalizeText(card.title),
    code: normalizeText(card.code),
    keywords: normalizeText((card.keywords ?? []).join(' ')),
    tags: normalizeText((card.tags ?? []).join(' ')),
    objectives: normalizeText((card.objectives ?? []).join(' ')),
    references: normalizeText((card.references ?? []).map((r) => `${r.standard} ${r.reference}`).join(' ')),
    short: normalizeText(card.shortDescription),
    structure: normalizeText([...(card.whenToUse ?? []), ...(card.deliverables ?? []), ...(card.tools ?? [])].join(' ')),
    content: normalizeText(contentText(card)),
  };
}

/** Score d'une fiche : 0 = écartée. */
export const scoreCard = (fields, query) => scoreFields(fields, query, WEIGHTS);

const has = (list, value) => !list?.length || list.includes(value);
const intersects = (list, values) => !list?.length || (values ?? []).some((v) => list.includes(v));

/** Filtres de facettes (tous cumulables). `statuses` vide : tous les statuts visibles. */
export function matchesFilters(card, f = {}) {
  return (
    (!f.phases?.length || f.phases.includes(card.phase) || (card.relatedPhases ?? []).some((p) => f.phases.includes(p))) &&
    has(f.categories, card.category) &&
    has(f.types, card.type) &&
    has(f.maturityLevels, card.maturityLevel) &&
    has(f.languages, card.language) &&
    has(f.statuses, card.status) &&
    intersects(f.roles, card.targetRoles) &&
    intersects(f.deliverables, card.deliverables) &&
    intersects(f.tools, card.tools) &&
    intersects(f.standards, [...(card.standards ?? []), ...(card.references ?? []).map((r) => r.standard)]) &&
    intersects(
      f.tags,
      (card.tags ?? []).map((t) => normalizeText(t)),
    ) &&
    (!f.ids || f.ids.includes(card.id)) &&
    (!f.reviewDue || Boolean(card.reviewDue))
  );
}

const SORTERS = {
  title: (a, b) => a.card.title.localeCompare(b.card.title, 'fr'),
  category: (a, b) => a.card.category.localeCompare(b.card.category) || a.card.title.localeCompare(b.card.title, 'fr'),
  updatedAt: (a, b) => b.card.updatedAt.localeCompare(a.card.updatedAt),
  popularity: (a, b) => b.popularity - a.popularity || a.card.title.localeCompare(b.card.title, 'fr'),
  relevance: (a, b) => b.score - a.score || b.popularity - a.popularity || a.card.title.localeCompare(b.card.title, 'fr'),
};
/** Popularité = utilisations partagées (duplications, tâches, documents, liens…) + consultations locales de la personne. */
export const popularityOf = (card, localViews = 0) =>
  (card.usageStats?.duplications ?? 0) +
  (card.usageStats?.tasks ?? 0) +
  (card.usageStats?.documents ?? 0) +
  (card.usageStats?.risks ?? 0) +
  (card.usageStats?.decisions ?? 0) +
  (card.usageStats?.links ?? 0) +
  localViews;

/**
 * @param {object[]} cards fiches autorisées
 * @param {{ text?: string, filters?: object, sort?: string, direction?: 'asc'|'desc', localViews?: Record<string, number> }} criteria
 * @returns {{ items: object[], total: number, query: object }} éléments `{ card, score, popularity }`
 */
export function searchCards(cards, { text = '', filters = {}, sort = 'relevance', direction, localViews = {} } = {}) {
  const query = parseQuery(text);
  const items = [];
  for (const card of cards) {
    if (!matchesFilters(card, filters)) continue;
    const score = scoreCard(indexOf(card), query);
    if (score > 0) items.push({ card, score, popularity: popularityOf(card, localViews[card.id] ?? 0) });
  }
  const order = SORTERS[sort] ?? SORTERS.relevance;
  items.sort(direction === 'asc' ? (a, b) => -order(a, b) : order);
  return { items, total: items.length, query };
}

export function paginate(items, { page = 1, size = 20 } = {}) {
  const start = (page - 1) * size;
  const slice = items.slice(start, start + size);
  const remaining = Math.max(0, items.length - start - slice.length);
  return { items: slice, total: items.length, page, size, shown: start + slice.length, remaining, hasMore: remaining > 0 };
}

/** Suggestions par préfixe (titres, mots-clés, tags, catégories, codes) : sans accent ni casse, dédupliquées, limitées. */
export function suggest(cards, prefix, { limit = 8, labels = {} } = {}) {
  const p = normalizeText(prefix).trim();
  if (p.length < 2) return [];
  const seen = new Map();
  const add = (text, kind) => {
    const key = normalizeText(text);
    if (!key.includes(p) || seen.has(key)) return;
    seen.set(key, { text, kind, rank: key.startsWith(p) ? 0 : 1 });
  };
  for (const c of cards) {
    add(c.title, 'title');
    for (const k of c.keywords ?? []) add(k, 'keyword');
    for (const t of c.tags ?? []) add(t, 'tag');
    add(labels[c.category] ?? '', 'category');
  }
  return [...seen.values()].sort((a, b) => a.rank - b.rank || a.text.localeCompare(b.text, 'fr')).slice(0, limit);
}
