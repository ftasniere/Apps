/**
 * Centre de notifications générique (fonctions PURES) : normalisation, fusion, filtrage, tri et décompte d'éléments venus de
 * sources différentes. Aucune dépendance métier : les sources (documents, communications, risques…) sont branchées plus haut.
 * Un élément : { id, source, category, severity, title, message, projectId, entity, route, date, read, fingerprint }.
 */
export const SEVERITIES = Object.freeze([
  { code: 'critical', label: 'Critique', rank: 0 },
  { code: 'warning', label: 'À traiter', rank: 1 },
  { code: 'info', label: 'Information', rank: 2 },
]);
const RANK = Object.fromEntries(SEVERITIES.map((s) => [s.code, s.rank]));
export const severityLabel = (code) => SEVERITIES.find((s) => s.code === code)?.label ?? code;

/** Élément complet et sûr : champs obligatoires bornés, sévérité connue, jamais de HTML (affichage en texte). */
export function normalizeItem(raw) {
  return {
    id: String(raw.id),
    source: raw.source ?? 'computed',
    category: String(raw.category),
    severity: RANK[raw.severity] === undefined ? 'info' : raw.severity,
    title: String(raw.title ?? '').slice(0, 200),
    message: String(raw.message ?? '').slice(0, 500),
    projectId: raw.projectId ?? null,
    entity: raw.entity ?? null,
    route: raw.route ?? null,
    date: raw.date ?? null,
    read: Boolean(raw.read),
    fingerprint: String(raw.fingerprint ?? raw.id),
  };
}

/** Fusion sans doublon (même identifiant : le premier est conservé). */
export function mergeItems(lists) {
  const seen = new Set();
  const out = [];
  for (const item of lists.flat()) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** Plus sévère d'abord, puis non lus, puis date décroissante, puis titre. */
export const sortItems = (items) =>
  [...items].sort(
    (a, b) =>
      RANK[a.severity] - RANK[b.severity] ||
      Number(a.read) - Number(b.read) ||
      (b.date ?? '').localeCompare(a.date ?? '') ||
      a.title.localeCompare(b.title, 'fr'),
  );

/** Filtres : catégories, sévérités, projet, source, non lus seulement, texte (titre et message). */
export function filterItems(items, { categories, severities, projectId, source, unreadOnly = false, text = '' } = {}) {
  const q = String(text).trim().toLowerCase();
  return items.filter(
    (i) =>
      (!categories?.length || categories.includes(i.category)) &&
      (!severities?.length || severities.includes(i.severity)) &&
      (!projectId || i.projectId === projectId) &&
      (!source || i.source === source) &&
      (!unreadOnly || !i.read) &&
      (!q || `${i.title} ${i.message}`.toLowerCase().includes(q)),
  );
}

/** Décomptes : total, non lus, critiques non lus, par catégorie (non lus). */
export function summarize(items) {
  const unread = items.filter((i) => !i.read);
  const byCategory = {};
  for (const i of unread) byCategory[i.category] = (byCategory[i.category] ?? 0) + 1;
  return {
    total: items.length,
    unread: unread.length,
    critical: unread.filter((i) => i.severity === 'critical').length,
    byCategory,
  };
}
