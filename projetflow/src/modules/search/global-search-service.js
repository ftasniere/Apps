/**
 * Recherche globale multi-objets : projets, tâches, jalons, risques, décisions, documents, communications, réunions et fiches
 * méthode. Chaque type est lu auprès de sa SOURCE (droits, visibilité des projets, confidentialité et statut des fiches déjà
 * appliqués) ; aucun index n'est stocké : le texte normalisé est mis en cache par enregistrement (clé = objet lu dans le fichier),
 * donc un fichier modifié ou relu donne automatiquement un index à jour. Un type dont la source est illisible (module désactivé,
 * droit absent) est signalé dans `unavailable`, jamais ignoré en silence.
 */
import { highlightSegments, parseQuery, scoreFields, snippetSegments, termsOf } from '../../core/global-search.js';
import { normalizeText } from '../../core/text.js';
import { routeOf, typeLabel } from '../links/entity-link-model.js';
import { phaseLabel, statusLabel } from './search-labels.js';

export const SEARCH_TYPES = Object.freeze([
  'project',
  'task',
  'milestone',
  'risk',
  'decision',
  'document',
  'communication',
  'meeting',
  'methodology',
]);
const WEIGHTS = { title: 8, code: 6, tags: 5, summary: 3, body: 1 };
const MIN_LENGTH = 2;
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

export function createGlobalSearchService({ auth, sources }) {
  /** Cache du texte normalisé : clé = objet brut (identité), jamais écrit nulle part. */
  const cache = new WeakMap();
  function entryOf(type, row, source) {
    let hit = cache.get(row.raw);
    if (!hit || hit.type !== type) {
      const f = source.fields(row.raw);
      hit = {
        type,
        text: f,
        norm: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, normalizeText(Array.isArray(v) ? v.join(' ') : v)])),
      };
      cache.set(row.raw, hit);
    }
    return hit;
  }

  return {
    types: SEARCH_TYPES.map((code) => ({ code, label: typeLabel(code) })),

    /**
     * @param {string} text requête (ET, OU, -exclusion, « expression »)
     * @param {{ types?: string[], projectIds?: string[], limit?: number, offset?: number }} [options]
     * @returns {Promise<{ items: object[], total: number, counts: Record<string, number>, terms: string[], unavailable: string[], tooShort: boolean }>}
     */
    async search(text, { types = [], projectIds = [], limit = DEFAULT_LIMIT, offset = 0 } = {}) {
      auth.assertCan('projects.read');
      const query = parseQuery(text);
      const terms = termsOf(query);
      const empty = { items: [], total: 0, counts: {}, terms, unavailable: [], tooShort: false };
      if (String(text ?? '').trim().length < MIN_LENGTH || (!query.groups.length && !query.exclude.length))
        return { ...empty, tooShort: true };

      const unavailable = [];
      const projectRows = new Map();
      try {
        for (const p of await sources.project.load()) projectRows.set(p.id, p);
      } catch {
        unavailable.push('project');
      }
      const hits = [];
      for (const type of SEARCH_TYPES) {
        const source = sources[type];
        if (!source?.fields) continue;
        let rows;
        try {
          rows = await (source.loadAll ? source.loadAll() : source.load());
        } catch (error) {
          if (error?.code !== 'E_MODULE_DISABLED') unavailable.push(type);
          continue;
        }
        for (const row of rows) {
          if (row.deleted || row.restricted) continue;
          const entry = entryOf(type, row, source);
          const score = scoreFields(entry.norm, query, WEIGHTS);
          if (score > 0) hits.push({ type, row, entry, score });
        }
      }

      const counts = {};
      for (const h of hits) counts[h.type] = (counts[h.type] ?? 0) + 1;
      const wanted = types.length ? new Set(types) : null;
      const scoped = hits.filter((h) => (!wanted || wanted.has(h.type)) && (!projectIds.length || projectIds.includes(h.row.projectId)));
      scoped.sort(
        (a, b) => b.score - a.score || (b.row.date ?? '').localeCompare(a.row.date ?? '') || a.row.label.localeCompare(b.row.label, 'fr'),
      );
      const size = Math.min(Math.max(1, limit), MAX_LIMIT);
      const page = scoped.slice(offset, offset + size);
      const items = page.map(({ type, row, entry, score }) => {
        const project = projectRows.get(row.projectId);
        const phase = row.phase ?? project?.phase ?? null;
        const body = [entry.text.summary, entry.text.body].flat().filter(Boolean).join(' ');
        return {
          type,
          typeLabel: typeLabel(type),
          id: row.id,
          label: row.label,
          titleSegments: highlightSegments(row.label, terms),
          snippetSegments: snippetSegments(body, terms),
          projectId: row.projectId ?? null,
          projectLabel: project ? project.label : null,
          phase,
          phaseLabel: phaseLabel(phase),
          status: row.status ?? null,
          statusLabel: statusLabel(type, row.status),
          date: row.date ?? null,
          score,
          route: routeOf({ type, id: row.id, projectId: row.projectId }),
        };
      });
      return { items, total: scoped.length, counts, terms, unavailable, tooShort: false };
    },
  };
}
