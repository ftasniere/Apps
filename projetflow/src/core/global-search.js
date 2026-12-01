/**
 * Moteur de recherche générique (fonctions PURES, sans dépendance métier) : analyse de requête (ET, OU, exclusion, expression exacte),
 * score pondéré sur des champs déjà normalisés (sans accent ni casse), extraits et mise en évidence des termes.
 * Syntaxe : plusieurs mots = ET ; `OU` ; `-mot` ou `SAUF mot` (exclusion) ; « phrase exacte » entre guillemets.
 */
import { normalizeText } from './text.js';

/** @returns {{ groups: { terms: string[] }[][], exclude: string[], text: string }} groupes ET de choix OU ; `terms` = mots d'une même expression */
export function parseQuery(input) {
  const tokens = [];
  const re = /"([^"]*)"|(\S+)/g;
  for (const m of String(input ?? '').matchAll(re)) tokens.push(m[1] !== undefined ? { phrase: m[1] } : { word: m[2] });
  const groups = [];
  const exclude = [];
  let orNext = false;
  let notNext = false;
  for (const t of tokens) {
    const word = t.word;
    const upper = word?.toUpperCase();
    if (upper === 'OU' || upper === 'OR') {
      orNext = groups.length > 0;
      continue;
    }
    if (upper === 'ET' || upper === 'AND') continue;
    if (upper === 'SAUF' || upper === 'NOT') {
      notNext = true;
      continue;
    }
    let text = t.phrase ?? word;
    let negative = notNext;
    if (word?.startsWith('-') && word.length > 1) {
      negative = true;
      text = word.slice(1);
    }
    notNext = false;
    const normalized = normalizeText(text).trim();
    if (!normalized) continue;
    if (negative) {
      exclude.push(normalized);
      orNext = false;
      continue;
    }
    const alt = { terms: [normalized] };
    if (orNext && groups.length) groups.at(-1).push(alt);
    else groups.push([alt]);
    orNext = false;
  }
  return { groups, exclude, text: input ?? '' };
}

function scoreAlternative(fields, alt, weights) {
  let total = 0;
  for (const term of alt.terms) {
    let best = 0;
    for (const [key, text] of Object.entries(fields)) if (text.includes(term)) best = Math.max(best, weights[key] ?? 1);
    if (!best) return 0;
    total += best;
  }
  return total;
}
/** Score : 0 = écarté (un groupe ET sans correspondance, ou une exclusion trouvée). Sans requête : 1. */
export function scoreFields(fields, query, weights) {
  if (query.exclude.some((x) => Object.values(fields).some((text) => text.includes(x)))) return 0;
  if (!query.groups.length) return 1;
  let total = 0;
  for (const group of query.groups) {
    const best = Math.max(...group.map((alt) => scoreAlternative(fields, alt, weights)));
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** Termes positifs d'une requête analysée (pour la mise en évidence). */
export const termsOf = (query) => [...new Set(query.groups.flatMap((g) => g.flatMap((a) => a.terms)))];

/** Texte normalisé + table de correspondance vers le texte d'origine (la normalisation peut changer la longueur). */
function normalizedWithMap(text) {
  let out = '';
  const map = [];
  [...String(text ?? '')].reduce((pos, ch) => {
    const n = normalizeText(ch);
    for (const c of n) {
      out += c;
      map.push(pos);
    }
    return pos + ch.length;
  }, 0);
  return { out, map };
}

/**
 * Découpe un texte en segments `{ text, hit }` : les termes (sans accent ni casse) sont marqués. Le rendu se fait en nœuds
 * texte (jamais en HTML) : un contenu hostile reste du texte.
 */
export function highlightSegments(text, terms) {
  const source = String(text ?? '');
  const { out, map } = normalizedWithMap(source);
  const ranges = [];
  for (const term of terms) {
    if (!term) continue;
    for (let at = out.indexOf(term); at !== -1; at = out.indexOf(term, at + term.length)) {
      ranges.push([map[at], map[at + term.length - 1] + 1]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  const segments = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: source.slice(cursor, start), hit: false });
    segments.push({ text: source.slice(start, end), hit: true });
    cursor = end;
  }
  if (cursor < source.length) segments.push({ text: source.slice(cursor), hit: false });
  return segments.length ? segments : [{ text: source, hit: false }];
}

/** Extrait d'au plus `radius` caractères de part et d'autre de la première occurrence, termes en évidence. */
export function snippetSegments(text, terms, radius = 60) {
  const source = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const { out, map } = normalizedWithMap(source);
  let first = -1;
  for (const term of terms) {
    const at = term ? out.indexOf(term) : -1;
    if (at !== -1 && (first === -1 || at < first)) first = at;
  }
  if (first === -1) return source ? [{ text: source.slice(0, radius * 2), hit: false }] : [];
  const start = Math.max(0, map[first] - radius);
  const end = Math.min(source.length, map[first] + radius);
  const cut = source.slice(start, end);
  const segments = highlightSegments(cut, terms);
  if (start > 0) segments.unshift({ text: '…', hit: false });
  if (end < source.length) segments.push({ text: '…', hit: false });
  return segments;
}
