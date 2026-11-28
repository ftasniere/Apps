/** Matrice de priorisation : score pondéré (0–100) de cinq critères, risque et budget calculés, trois critères saisis. Fonctions PURES. */

const valid = (v) => Number.isInteger(v) && v >= 1 && v <= 5;
export const CRITERIA = Object.freeze(
  [
    { code: 'value', label: 'Valeur stratégique', inverted: false, input: true },
    { code: 'complexity', label: 'Complexité', inverted: true, input: true },
    { code: 'risk', label: 'Risque', inverted: true, input: false },
    { code: 'budget', label: 'Budget', inverted: true, input: false },
    { code: 'urgency', label: 'Urgence', inverted: false, input: true },
  ].map((c) => Object.freeze(c)),
);
export const DEFAULT_WEIGHTS = Object.freeze({ value: 30, complexity: 15, risk: 20, budget: 15, urgency: 20 });
export const NEUTRAL = 3;

export function validateWeights(weights) {
  const errors = {};
  let total = 0;
  for (const { code, label } of CRITERIA) {
    const w = weights?.[code];
    if (!Number.isInteger(w) || w < 0 || w > 100) errors[code] = `${label} : poids entier de 0 à 100.`;
    else total += w;
  }
  if (!Object.keys(errors).length && total !== 100) errors.total = `Le total des poids doit valoir 100 (actuellement ${total}).`;
  return errors;
}

/** Score de risque 1–5 : criticité maximale des risques ouverts (opportunités exclues) rapportée à l'échelle de la matrice. */
export function riskScoreOf(risks, matrix) {
  const max = matrix.probability.length * matrix.impact.length;
  let top = 0;
  for (const r of risks) if (!r.deletedAt && r.status !== 'closed' && r.kind !== 'opportunity' && r.criticality > top) top = r.criticality;
  return top === 0 ? 1 : Math.min(5, Math.max(1, Math.ceil((5 * top) / max)));
}

/** Score budgétaire 1–5 : tranche relative du budget prévu parmi les projets comparés (égalités = même tranche, aucune donnée = neutre). */
export function budgetScores(projects) {
  const scores = new Map(projects.map((p) => [p.id, NEUTRAL]));
  const priced = projects
    .filter((p) => Number.isInteger(p.budget?.planned?.amountMinor))
    .map((p) => ({ id: p.id, amount: p.budget.planned.amountMinor }));
  if (new Set(priced.map((p) => p.amount)).size < 2) return scores;
  priced.sort((a, b) => a.amount - b.amount);
  priced.forEach((p) => {
    const first = priced.findIndex((q) => q.amount === p.amount);
    scores.set(p.id, 1 + Math.floor((first * 5) / priced.length));
  });
  return scores;
}

/** @returns {{ total: number, criteria: Record<string, number> }} total 0–100 */
export function scoreProject(criteria, weights) {
  let sum = 0;
  let weightSum = 0;
  for (const { code, inverted } of CRITERIA) {
    const w = weights[code] ?? 0;
    const s = criteria[code] ?? NEUTRAL;
    sum += w * (inverted ? (5 - s) / 4 : (s - 1) / 4);
    weightSum += w;
  }
  return { total: weightSum ? Math.round((sum / weightSum) * 100) : 0, criteria };
}

export function rankProjects({ projects, entries, risks, matrix, weights }) {
  const entryOf = new Map(entries.map((e) => [e.projectId, e]));
  const risksOf = new Map();
  for (const r of risks) (risksOf.get(r.projectId) ?? risksOf.set(r.projectId, []).get(r.projectId)).push(r);
  const budgets = budgetScores(projects);
  return projects
    .map((p) => {
      const scores = entryOf.get(p.id)?.scores ?? {};
      const missing = CRITERIA.filter((c) => c.input && !valid(scores[c.code])).map((c) => c.code);
      const criteria = {};
      for (const c of CRITERIA) {
        if (c.code === 'risk') criteria.risk = riskScoreOf(risksOf.get(p.id) ?? [], matrix);
        else if (c.code === 'budget') criteria.budget = budgets.get(p.id);
        else criteria[c.code] = missing.includes(c.code) ? NEUTRAL : scores[c.code];
      }
      return { projectId: p.id, name: p.name ?? p.id, ...scoreProject(criteria, weights), missing };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'fr') || a.projectId.localeCompare(b.projectId))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}
