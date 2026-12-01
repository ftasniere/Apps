/**
 * Modèle « Météo projet » : statuts, dimensions, tendances, calcul du statut global, comparaison avec la période précédente.
 * Fonctions PURES (aucun accès aux données). La météo est un enregistrement SÉPARÉ : elle ne modifie jamais le projet.
 */
const freeze = (items) => Object.freeze(items.map((i) => Object.freeze({ ...i })));

/** `score` : gravité croissante. `symbol` : forme associée (l'information ne repose jamais sur la couleur seule). */
export const STATUSES = freeze([
  { code: 'green', label: 'Vert', score: 0, symbol: 'circle' },
  { code: 'amber', label: 'Orange', score: 1, symbol: 'triangle' },
  { code: 'red', label: 'Rouge', score: 2, symbol: 'square' },
]);
export const DIMENSIONS = freeze([
  { code: 'planning', label: 'Planning', computed: true },
  { code: 'budget', label: 'Budget', computed: true },
  { code: 'scope', label: 'Périmètre', computed: false },
  { code: 'quality', label: 'Qualité', computed: false },
  { code: 'risks', label: 'Risques', computed: true },
  { code: 'resources', label: 'Ressources', computed: true },
  { code: 'stakeholders', label: 'Parties prenantes', computed: true },
  { code: 'decisions', label: 'Décisions', computed: true },
  { code: 'communication', label: 'Communication', computed: true },
]);
export const TRENDS = freeze([
  { code: 'improving', label: 'Amélioration', symbol: '↗' },
  { code: 'stable', label: 'Stable', symbol: '→' },
  { code: 'degrading', label: 'Dégradation', symbol: '↘' },
]);
export const WEATHER_STATES = freeze([
  { code: 'draft', label: 'Brouillon' },
  { code: 'validated', label: 'Validée' },
]);
export const LIMITS = Object.freeze({ text: 2000, items: 20, itemText: 300, audit: 100, risks: 10 });

export const labelOf = (items, code) => items.find((i) => i.code === code)?.label ?? code ?? '—';
export const scoreOf = (status) => STATUSES.find((s) => s.code === status)?.score ?? 0;
export const statusOfScore = (score) => STATUSES.find((s) => s.score === score)?.code ?? 'green';
export const isStatus = (code) => STATUSES.some((s) => s.code === code);
export const isDimension = (code) => DIMENSIONS.some((d) => d.code === code);

/** Règle par défaut : un rouge ⇒ rouge ; un orange sans rouge ⇒ orange ; sinon vert. Paramétrable par l'Administrateur. */
export const DEFAULT_GLOBAL_RULE = Object.freeze({
  redIfAnyRed: true,
  redIfAmberAtLeast: null,
  amberIfAnyAmber: true,
  amberIfAmberAtLeast: null,
});

/**
 * Statut global calculé à partir des statuts par dimension.
 * @param {{ status: string }[]} dimensions
 * @returns {{ status: string, reason: string }}
 */
export function computeGlobalStatus(dimensions, rule = DEFAULT_GLOBAL_RULE) {
  const r = { ...DEFAULT_GLOBAL_RULE, ...rule };
  const count = (code) => dimensions.filter((d) => d.status === code).length;
  const [reds, ambers] = [count('red'), count('amber')];
  if (r.redIfAnyRed && reds >= 1) return { status: 'red', reason: `${reds} dimension(s) rouge(s).` };
  if (r.redIfAmberAtLeast && ambers >= r.redIfAmberAtLeast)
    return { status: 'red', reason: `${ambers} dimension(s) orange(s) (seuil ${r.redIfAmberAtLeast}).` };
  if (reds >= 1 && !r.redIfAnyRed) return { status: 'amber', reason: `${reds} dimension(s) rouge(s) sous le seuil de déclenchement.` };
  if (r.amberIfAnyAmber && ambers >= 1) return { status: 'amber', reason: `${ambers} dimension(s) orange(s).` };
  if (r.amberIfAmberAtLeast && ambers >= r.amberIfAmberAtLeast)
    return { status: 'amber', reason: `${ambers} dimension(s) orange(s) (seuil ${r.amberIfAmberAtLeast}).` };
  return { status: 'green', reason: 'Aucune dimension orange ou rouge.' };
}

/** Tendance entre deux statuts : une baisse de gravité est une amélioration. */
export function trendOf(previous, current) {
  if (!previous || !current) return 'stable';
  const delta = scoreOf(current) - scoreOf(previous);
  return delta < 0 ? 'improving' : delta > 0 ? 'degrading' : 'stable';
}

/** Comparaison avec la météo précédente : globale, par dimension et par indicateur numérique. */
export function compareWeather(current, previous) {
  if (!previous)
    return { hasPrevious: false, global: { trend: 'stable', from: null, to: current.globalStatus }, dimensions: [], indicators: [] };
  const dimensions = current.dimensions.map((d) => {
    const before = previous.dimensions.find((p) => p.code === d.code)?.status ?? null;
    return { code: d.code, from: before, to: d.status, trend: trendOf(before, d.status), changed: before !== null && before !== d.status };
  });
  const pairs = [
    ['progress', 'Avancement (points)', (i) => i?.progress?.value],
    ['spent', 'Budget consommé (%)', (i) => i?.budget?.spentPercent],
    ['lateTasks', 'Tâches en retard', (i) => i?.schedule?.lateTasks],
    ['criticalRisks', 'Risques critiques', (i) => i?.risks?.critical],
    ['pendingDecisions', 'Décisions en attente', (i) => i?.decisions?.pending],
    ['overdueActions', 'Actions en retard', (i) => i?.actions?.overdue],
  ];
  const indicators = pairs
    .map(([code, label, pick]) => ({ code, label, from: pick(previous.indicators) ?? null, to: pick(current.indicators) ?? null }))
    .map((p) => ({ ...p, delta: p.from === null || p.to === null ? null : Math.round((p.to - p.from) * 100) / 100 }));
  return {
    hasPrevious: true,
    global: { trend: trendOf(previous.globalStatus, current.globalStatus), from: previous.globalStatus, to: current.globalStatus },
    dimensions,
    indicators,
  };
}

/** Une période : dates ISO, début ≤ fin ; libellé facultatif. */
export const periodKey = (p) => `${p?.start ?? ''}/${p?.end ?? ''}`;
