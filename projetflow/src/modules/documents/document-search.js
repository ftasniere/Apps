/** Recherche, filtres, tri et pagination des documents. Fonctions PURES, sur des listes déjà autorisées pour l'utilisateur. */
import { normalizeText } from '../../core/text.js';
import { compareVersions, effectiveStatus, isDeleted } from './document-model.js';

const WEIGHTS = { title: 8, code: 6, tags: 5, keywords: 5, reference: 4, description: 3, meta: 2, text: 1 };

const wordsOf = (text) => normalizeText(text).split(/\s+/).filter(Boolean);
const haystacks = (doc) => ({
  title: normalizeText(doc.title),
  code: normalizeText(doc.code),
  tags: normalizeText((doc.tags ?? []).join(' ')),
  keywords: normalizeText((doc.keywords ?? []).join(' ')),
  reference: normalizeText(doc.reference),
  description: normalizeText(doc.description),
  meta: normalizeText(
    [doc.fileName, doc.type, doc.category, doc.phase, doc.mimeType, ...Object.values(doc.customFields ?? {}).map(String)].join(' '),
  ),
  text: normalizeText(doc.indexedText),
});

/** Score de pertinence : 0 si un mot n'est trouvé nulle part (tous les mots sont exigés, dans n'importe quel ordre). */
export function scoreDocument(doc, words) {
  if (!words.length) return 1;
  const fields = haystacks(doc);
  let score = 0;
  for (const word of words) {
    let best = 0;
    for (const [key, text] of Object.entries(fields)) if (text.includes(word)) best = Math.max(best, WEIGHTS[key]);
    if (!best) return 0;
    score += best;
  }
  return score;
}

const inList = (list, value) => !list?.length || list.includes(value);
const dateOnly = (iso) => String(iso ?? '').slice(0, 10);

function matches(doc, f, today) {
  const status = effectiveStatus(doc, today);
  if (isDeleted(doc) ? !f.includeDeleted : false) return false;
  if (doc.status === 'archived' && !f.includeArchived && !(f.statuses ?? []).includes('archived')) return false;
  if (
    !inList(f.projectIds, doc.projectId) ||
    !inList(f.types, doc.type) ||
    !inList(f.categories, doc.category) ||
    !inList(f.phases, doc.phase)
  )
    return false;
  if (!inList(f.statuses, status) || !inList(f.versions, doc.version) || !inList(f.confidentiality, doc.confidentiality)) return false;
  if (f.authorId && doc.authorId !== f.authorId) return false;
  if (f.ownerId && doc.ownerId !== f.ownerId) return false;
  if (f.validatorId && doc.validatorId !== f.validatorId) return false;
  if (f.reviewerId && !(doc.reviewers ?? []).includes(f.reviewerId)) return false;
  if (f.tags?.length && !f.tags.every((t) => (doc.tags ?? []).map(normalizeText).includes(normalizeText(t)))) return false;
  if (f.keywords?.length && !f.keywords.every((k) => (doc.keywords ?? []).map(normalizeText).includes(normalizeText(k)))) return false;
  const when = dateOnly(doc.updatedAt);
  if (f.from && when < f.from) return false;
  if (f.to && when > f.to) return false;
  if (f.ids && !f.ids.includes(doc.id)) return false;
  if (f.linked && !(doc.linkedEntities ?? []).some((l) => l.type === f.linked.type && l.id === f.linked.id)) return false;
  if (f.orphans && (doc.linkedEntities ?? []).length > 0) return false;
  return true;
}

const SORTERS = {
  title: (a, b) => normalizeText(a.title).localeCompare(normalizeText(b.title), 'fr'),
  date: (a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)),
  version: (a, b) => compareVersions(a.version, b.version),
  type: (a, b) => String(a.type).localeCompare(String(b.type)),
  status: (a, b) => String(a.status).localeCompare(String(b.status)),
};

/**
 * @param {object[]} documents
 * @param {{ text?: string, filters?: object, sort?: { key: string, direction?: 'asc'|'desc' } }} [criteria]
 * @param {{ today?: string }} [options]
 * @returns {{ items: object[], total: number }}
 */
export function searchDocuments(documents, { text = '', filters = {}, sort } = {}, { today } = {}) {
  const words = wordsOf(text);
  const scored = [];
  for (const doc of documents) {
    if (!matches(doc, filters, today)) continue;
    const score = scoreDocument(doc, words);
    if (score > 0) scored.push({ doc, score });
  }
  const key = sort?.key ?? (words.length ? 'relevance' : 'date');
  const direction = sort?.direction ?? (key === 'title' || key === 'type' ? 'asc' : 'desc');
  const compare =
    key === 'relevance'
      ? (a, b) => a.score - b.score || SORTERS.date(a.doc, b.doc)
      : (a, b) => (SORTERS[key] ?? SORTERS.date)(a.doc, b.doc);
  scored.sort((a, b) => (direction === 'asc' ? 1 : -1) * compare(a, b));
  return { items: scored.map((s) => s.doc), total: scored.length };
}

/** Pagination (ou chargement progressif : demander `page` suivante et concaténer). */
export function paginate(items, { page = 1, size = 20 } = {}) {
  const start = (page - 1) * size;
  const slice = items.slice(start, start + size);
  const remaining = Math.max(0, items.length - start - slice.length);
  return { items: slice, total: items.length, page, size, shown: start + slice.length, remaining, hasMore: remaining > 0 };
}
