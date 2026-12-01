/** Matrice de risques paramétrable : fonctions pures. Criticité = probabilité × impact ; niveaux déduits des seuils. */

const scale = (labels) => labels.map((label, index) => ({ level: index + 1, label }));

export const DEFAULT_GOVERNANCE = Object.freeze({
  probability: scale(['Très improbable', 'Improbable', 'Possible', 'Probable', 'Quasi certain']),
  impact: scale(['Négligeable', 'Mineur', 'Modéré', 'Majeur', 'Critique']),
  levels: [
    { code: 'low', label: 'Faible', min: 1 },
    { code: 'medium', label: 'Moyen', min: 5 },
    { code: 'high', label: 'Élevé', min: 10 },
    { code: 'critical', label: 'Critique', min: 15 },
  ],
  alertLevel: 'critical',
  alerts: { pendingDecisionDays: 7, actionDueSoonDays: 3, changeStalledDays: 7 },
});

/** Identifiant de l'enregistrement unique de réglages dans settings.json › governance. */
export const MATRIX_ID = 'matrix';

export const criticality = (probability, impact) => probability * impact;

export const resolveMatrix = (stored) => stored ?? DEFAULT_GOVERNANCE;

export function levelOf(matrix, score) {
  let found = matrix.levels[0];
  for (const level of matrix.levels) if (score >= level.min) found = level;
  return found;
}

export function criticalThreshold(matrix) {
  const m = resolveMatrix(matrix);
  return (m.levels.find((l) => l.code === m.alertLevel) ?? m.levels.at(-1)).min;
}

export const isAlerting = (matrix, score) => score >= criticalThreshold(matrix);

export function matrixCells(matrix) {
  const cells = [];
  for (const impact of [...matrix.impact].reverse()) {
    for (const probability of matrix.probability) {
      const score = criticality(probability.level, impact.level);
      cells.push({ probability: probability.level, impact: impact.level, score, level: levelOf(matrix, score) });
    }
  }
  return cells;
}

const inScale = (list, value) => Number.isInteger(value) && value >= 1 && value <= list.length;
export const fitsScale = (matrix, probability, impact) => inScale(matrix.probability, probability) && inScale(matrix.impact, impact);

const positiveInt = (n) => Number.isInteger(n) && n >= 1 && n <= 365;

function validateScale(list) {
  if (!Array.isArray(list) || list.length < 2 || list.length > 7) return 'L’échelle compte entre 2 et 7 niveaux.';
  if (list.some((item, i) => item.level !== i + 1)) return 'Les niveaux doivent être consécutifs à partir de 1.';
  if (list.some((item) => !String(item.label ?? '').trim())) return 'Chaque niveau porte un libellé.';
  return undefined;
}

/** Retourne un objet d'erreurs par champ (vide si valide). */
export function validateMatrix(matrix) {
  const errors = {};
  const probability = validateScale(matrix.probability);
  const impact = validateScale(matrix.impact);
  if (probability) errors.probability = probability;
  if (impact) errors.impact = impact;

  const levels = matrix.levels;
  const maxScore = (matrix.probability?.length ?? 0) * (matrix.impact?.length ?? 0);
  if (!Array.isArray(levels) || levels.length < 2) errors.levels = 'Au moins deux niveaux de criticité.';
  else if (levels.some((l) => !new RegExp('^[a-z][a-z0-9_]*$').test(l.code ?? '') || !String(l.label ?? '').trim()))
    errors.levels = 'Chaque niveau a un code (a-z, 0-9, _) et un libellé.';
  else if (levels[0].min !== 1) errors.levels = 'Le premier seuil vaut 1.';
  else if (levels.some((l, i) => !Number.isInteger(l.min) || (i > 0 && l.min <= levels[i - 1].min)))
    errors.levels = 'Les seuils sont des entiers strictement croissants.';
  else if (!probability && !impact && levels.at(-1).min > maxScore) errors.levels = `Un seuil dépasse la criticité maximale (${maxScore}).`;

  if (!Array.isArray(levels) || !levels.some((l) => l.code === matrix.alertLevel))
    errors.alertLevel = 'Le niveau d’alerte doit être un des niveaux définis.';

  const a = matrix.alerts ?? {};
  if (![a.pendingDecisionDays, a.actionDueSoonDays, a.changeStalledDays].every(positiveInt))
    errors.alerts = 'Les délais d’alerte sont des nombres de jours entiers (1 à 365).';
  return errors;
}
