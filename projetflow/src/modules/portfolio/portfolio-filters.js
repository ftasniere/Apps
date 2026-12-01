/** Lignes enrichies, filtres et regroupements du portefeuille (fonctions PURES). Une ligne = un projet + son rattachement + son niveau de risque. */
import { normalizeText, STATUSES } from '../projects/project-model.js';
import { levelOf, resolveMatrix } from '../governance/risk-matrix.js';

export const DIMENSIONS = Object.freeze(
  [
    { code: 'direction', label: 'Direction' },
    { code: 'program', label: 'Programme' },
    { code: 'portfolio', label: 'Portefeuille' },
    { code: 'year', label: 'Année' },
    { code: 'status', label: 'Statut' },
    { code: 'manager', label: 'Responsable' },
    { code: 'risk', label: 'Risque' },
  ].map((d) => Object.freeze(d)),
);

const byId = (list) => new Map((list ?? []).map((x) => [x.id, x]));

export function buildRows({
  projects,
  entries = [],
  portfolios = [],
  programs = [],
  directions = [],
  objectives = [],
  risks = [],
  matrix,
}) {
  const m = resolveMatrix(matrix);
  const entryOf = new Map(entries.map((e) => [e.projectId, e]));
  const pf = byId(portfolios);
  const pg = byId(programs);
  const dr = byId(directions);
  const ob = byId(objectives);
  const topRisk = new Map();
  for (const r of risks) {
    if (r.deletedAt || r.status === 'closed' || r.kind === 'opportunity') continue;
    if (!(topRisk.get(r.projectId) >= r.criticality)) topRisk.set(r.projectId, r.criticality);
  }
  return projects
    .filter((p) => !p.deletedAt)
    .map((project) => {
      const entry = entryOf.get(project.id);
      const top = topRisk.get(project.id);
      return {
        project,
        entry,
        portfolio: entry && pf.get(entry.portfolioId),
        program: entry?.programId ? pg.get(entry.programId) : undefined,
        direction: entry?.directionId ? dr.get(entry.directionId) : undefined,
        objectives: (entry?.objectiveIds ?? []).map((id) => ob.get(id)).filter(Boolean),
        riskScore: top ?? 0,
        riskLevel: top === undefined ? 'none' : levelOf(m, top).code,
        year: project.plannedStart ? Number(project.plannedStart.slice(0, 4)) : undefined,
      };
    });
}

const hasAny = (list) => Array.isArray(list) && list.length > 0;

/** Applique les critères (tous cumulatifs) ; une liste vide ou une valeur absente = pas de filtre. */
export function applyFilters(rows, criteria = {}) {
  const c = criteria ?? {};
  const terms = normalizeText(c.text).split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (c.portfolioId && r.entry?.portfolioId !== c.portfolioId) return false;
    if (c.programId && r.entry?.programId !== c.programId) return false;
    if (c.directionId && r.entry?.directionId !== c.directionId) return false;
    if (c.year !== undefined && c.year !== null && r.year !== c.year) return false;
    if (hasAny(c.statuses) && !c.statuses.includes(r.project.status)) return false;
    if (c.managerId && r.project.managerId !== c.managerId) return false;
    if (hasAny(c.riskLevels) && !c.riskLevels.includes(r.riskLevel)) return false;
    if (c.objectiveId && !(r.entry?.objectiveIds ?? []).includes(c.objectiveId)) return false;
    if (c.unlinked && r.entry) return false;
    if (terms.length) {
      const haystack = normalizeText(`${r.project.name} ${r.project.code} ${r.project.description ?? ''}`);
      if (!terms.every((t) => haystack.includes(t))) return false;
    }
    return true;
  });
}

const RISK_ORDER = ['critical', 'high', 'medium', 'low', 'none'];

/** Regroupe les lignes selon une dimension ; groupes triés (année croissante, statut du cycle de vie, risque décroissant, sinon taille puis libellé), « Sans … » en dernier. */
export function groupRows(rows, dimension, { managerName = (id) => id, matrix } = {}) {
  const m = resolveMatrix(matrix);
  const levelLabel = (code) => (code === 'none' ? 'Aucun risque' : (m.levels.find((l) => l.code === code)?.label ?? code));
  const spec = {
    direction: (r) => [r.direction?.id ?? '', r.direction?.name ?? 'Sans direction'],
    program: (r) => [r.program?.id ?? '', r.program?.name ?? 'Sans programme'],
    portfolio: (r) => [r.portfolio?.id ?? '', r.portfolio?.name ?? 'Sans portefeuille'],
    year: (r) => [String(r.year ?? ''), r.year === undefined ? 'Sans année' : String(r.year)],
    status: (r) => [r.project.status, STATUSES.find((s) => s.code === r.project.status)?.label ?? r.project.status],
    manager: (r) => [r.project.managerId ?? '', r.project.managerId ? managerName(r.project.managerId) : 'Sans responsable'],
    risk: (r) => [r.riskLevel, levelLabel(r.riskLevel)],
  }[dimension];
  if (!spec) throw new Error(`Dimension inconnue : ${dimension}`);
  const groups = new Map();
  for (const row of rows) {
    const [key, label] = spec(row);
    (groups.get(key) ?? groups.set(key, { key, label, rows: [] }).get(key)).rows.push(row);
  }
  const list = [...groups.values()];
  const empty = (g) => g.key === '';
  const compare =
    {
      year: (a, b) => a.key.localeCompare(b.key),
      status: (a, b) => STATUSES.findIndex((s) => s.code === a.key) - STATUSES.findIndex((s) => s.code === b.key),
      risk: (a, b) => RISK_ORDER.indexOf(a.key) - RISK_ORDER.indexOf(b.key),
    }[dimension] ?? ((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label, 'fr'));
  return list.sort((a, b) => Number(empty(a)) - Number(empty(b)) || compare(a, b));
}
