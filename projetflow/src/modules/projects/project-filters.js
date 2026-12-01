/** Filtres, recherche, tri et pagination progressive (fonctions pures, sans effet de bord). */
import { STATUSES, PRIORITIES, isClosed, normalizeText } from './project-model.js';

const rankOf = (items, code) => items.find((i) => i.code === code)?.rank ?? -1;

/** En retard : échéance prévue strictement dépassée et projet non clos. */
export const isLate = (project, today) => !isClosed(project.status) && Boolean(project.plannedEnd) && project.plannedEnd < today;
/** À risque : statut « En risque » ou santé rouge. */
export const isAtRisk = (project) => project.status === 'at_risk' || project.health === 'red';

/**
 * @param {object[]} projects
 * @param {{ text?: string, statuses?: string[], managerId?: string, priorities?: string[], dateFrom?: string, dateTo?: string,
 *   budgetMin?: number, budgetMax?: number, custom?: Record<string, unknown>, late?: boolean, atRisk?: boolean, includeArchived?: boolean }} criteria
 */
export function filterProjects(projects, criteria = {}, { today } = {}) {
  const terms = normalizeText(criteria.text).split(/\s+/).filter(Boolean);
  const { statuses = [], priorities = [] } = criteria;
  return projects.filter((p) => {
    if (p.deletedAt) return false;
    if (p.status === 'archived' && !criteria.includeArchived && !statuses.includes('archived')) return false;
    if (statuses.length && !statuses.includes(p.status)) return false;
    if (priorities.length && !priorities.includes(p.priority)) return false;
    if (criteria.managerId && p.managerId !== criteria.managerId) return false;
    // Période : la période prévue du projet chevauche [dateFrom, dateTo] (bornes absentes = ouvertes).
    if (criteria.dateTo && p.plannedStart && p.plannedStart > criteria.dateTo) return false;
    if (criteria.dateFrom && p.plannedEnd && p.plannedEnd < criteria.dateFrom) return false;
    const planned = p.budget?.planned?.amountMinor;
    if (criteria.budgetMin !== undefined && !(planned >= criteria.budgetMin)) return false;
    if (criteria.budgetMax !== undefined && !(planned <= criteria.budgetMax)) return false;
    for (const [key, wanted] of Object.entries(criteria.custom ?? {}))
      if (wanted !== '' && wanted !== undefined && p.custom?.[key] !== wanted) return false;
    if (criteria.late && !isLate(p, today)) return false;
    if (criteria.atRisk && !isAtRisk(p)) return false;
    if (terms.length) {
      const haystack = normalizeText(`${p.name} ${p.code} ${p.description ?? ''}`);
      if (!terms.every((t) => haystack.includes(t))) return false;
    }
    return true;
  });
}

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

const KEYS = {
  name: (p) => p.name ?? '',
  code: (p) => p.code ?? '',
  status: (p) => rankOf(STATUSES, p.status),
  priority: (p) => rankOf(PRIORITIES, p.priority),
  plannedEnd: (p) => p.plannedEnd ?? '9999-12-31',
  progress: (p) => p.progress ?? 0,
  budget: (p) => p.budget?.planned?.amountMinor ?? -1,
  updatedAt: (p) => p.updatedAt ?? '',
};

/** Tri stable, sans modifier la liste d'origine. `managerName(id)` permet le tri par responsable. */
export function sortProjects(projects, { key = 'name', direction = 'asc' } = {}, { managerName = (id) => id } = {}) {
  const read = key === 'manager' ? (p) => managerName(p.managerId) ?? '' : (KEYS[key] ?? KEYS.name);
  const sign = direction === 'desc' ? -1 : 1;
  return projects
    .map((project, index) => ({ project, index, value: read(project) }))
    .sort((a, b) => {
      const order =
        typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value : collator.compare(String(a.value), String(b.value));
      return order * sign || a.index - b.index;
    })
    .map((entry) => entry.project);
}

/** Chargement progressif : `page` n affiche les n×size premiers éléments (« Afficher plus »). */
export function paginate(items, { page = 1, size = 20 } = {}) {
  const shown = Math.min(items.length, page * size);
  return { items: items.slice(0, shown), total: items.length, shown, remaining: items.length - shown, hasMore: shown < items.length };
}

export const SORT_KEYS = Object.freeze([
  { key: 'name', label: 'Nom' },
  { key: 'code', label: 'Code' },
  { key: 'status', label: 'Statut' },
  { key: 'priority', label: 'Priorité' },
  { key: 'manager', label: 'Chef de projet' },
  { key: 'plannedEnd', label: 'Échéance' },
  { key: 'progress', label: 'Avancement' },
  { key: 'budget', label: 'Budget prévu' },
  { key: 'updatedAt', label: 'Dernière modification' },
]);
