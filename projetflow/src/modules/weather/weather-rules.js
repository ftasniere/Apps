/**
 * Règles et seuils de la météo : valeurs PAR DÉFAUT (réglables par l'Administrateur, jamais imposées par le code),
 * validation des réglages et évaluation d'un statut par dimension à partir des indicateurs. Fonctions pures.
 */
import { DEFAULT_GLOBAL_RULE, DIMENSIONS } from './weather-model.js';

export const DEFAULT_THRESHOLDS = Object.freeze({
  planning: Object.freeze({ amberLateTasks: 1, redLateTasks: 5, amberProgressGap: 10, redProgressGap: 20, redOverdueDays: 14 }),
  budget: Object.freeze({ amberSpentPercent: 90, redSpentPercent: 100, amberCommittedPercent: 100, redCommittedPercent: 110 }),
  risks: Object.freeze({ criticalCriticality: 15, highCriticality: 10, amberOverdueActions: 1, redOverdueActions: 3 }),
  decisions: Object.freeze({ amberPending: 1, redPending: 3, amberAgeDays: 7, redAgeDays: 30 }),
  communication: Object.freeze({ amberLate: 1, redLate: 3, amberCoverage: 80, redCoverage: 50 }),
  stakeholders: Object.freeze({ amberAtRisk: 1, redAtRisk: 3 }),
  resources: Object.freeze({ capacityDays: 20, amberOverloaded: 1, redOverloaded: 3 }),
});

export const DEFAULT_WEATHER_SETTINGS = Object.freeze({ id: 'weather', globalRule: DEFAULT_GLOBAL_RULE, thresholds: DEFAULT_THRESHOLDS });

/** Réglages effectifs : valeurs enregistrées, complétées par les valeurs par défaut (jamais l'inverse). */
export function resolveSettings(stored) {
  const thresholds = {};
  for (const [dimension, defaults] of Object.entries(DEFAULT_THRESHOLDS))
    thresholds[dimension] = { ...defaults, ...(stored?.thresholds?.[dimension] ?? {}) };
  return { id: DEFAULT_WEATHER_SETTINGS.id, globalRule: { ...DEFAULT_GLOBAL_RULE, ...(stored?.globalRule ?? {}) }, thresholds };
}

/** @returns {Record<string, string>} erreurs par champ (vide si valides) */
export function validateSettings(settings) {
  const errors = {};
  const rule = settings.globalRule ?? {};
  for (const key of ['redIfAnyRed', 'amberIfAnyAmber'])
    if (typeof rule[key] !== 'boolean') errors[`globalRule.${key}`] = 'Valeur oui / non attendue.';
  for (const key of ['redIfAmberAtLeast', 'amberIfAmberAtLeast'])
    if (rule[key] !== null && rule[key] !== undefined && (!Number.isInteger(rule[key]) || rule[key] < 1 || rule[key] > DIMENSIONS.length))
      errors[`globalRule.${key}`] = `Seuil entier de 1 à ${DIMENSIONS.length}, ou vide.`;
  for (const [dimension, defaults] of Object.entries(DEFAULT_THRESHOLDS)) {
    const values = settings.thresholds?.[dimension] ?? {};
    for (const key of Object.keys(defaults)) {
      const v = values[key];
      if (!Number.isFinite(v) || v < 0 || v > 100_000) errors[`thresholds.${dimension}.${key}`] = 'Nombre positif attendu.';
    }
    // Un seuil rouge ne peut pas être plus tolérant que le seuil orange correspondant.
    for (const key of Object.keys(defaults)) {
      if (!key.startsWith('amber')) continue;
      const red = `red${key.slice(5)}`;
      if (red in defaults && Number.isFinite(values[key]) && Number.isFinite(values[red])) {
        const lowerIsWorse = key.endsWith('Coverage');
        if (lowerIsWorse ? values[red] > values[key] : values[red] < values[key])
          errors[`thresholds.${dimension}.${red}`] = 'Le seuil rouge doit être plus sévère que le seuil orange.';
      }
    }
  }
  return errors;
}

/**
 * Statut PROPOSÉ pour une dimension à partir des indicateurs. `null` : dimension saisie à la main (périmètre, qualité).
 * @returns {{ status: string, reasons: string[] } | null}
 */
export function evaluateDimension(code, indicators, thresholds = DEFAULT_THRESHOLDS) {
  const t = thresholds[code];
  const i = indicators;
  const tiers = []; // [score, raison]
  const add = (score, reason) => tiers.push({ score, reason });
  switch (code) {
    case 'planning': {
      const late = i.schedule.lateTasks + i.schedule.lateMilestones;
      if (late >= t.redLateTasks) add(2, `${late} tâche(s) ou jalon(s) en retard (seuil rouge ${t.redLateTasks}).`);
      else if (late >= t.amberLateTasks) add(1, `${late} tâche(s) ou jalon(s) en retard.`);
      if (i.progress.gap >= t.redProgressGap) add(2, `Avancement ${i.progress.value} % pour ${i.progress.expected} % attendus.`);
      else if (i.progress.gap >= t.amberProgressGap) add(1, `Avancement ${i.progress.value} % pour ${i.progress.expected} % attendus.`);
      if (i.schedule.daysOverdue > t.redOverdueDays) add(2, `Fin prévue dépassée de ${i.schedule.daysOverdue} jours.`);
      else if (i.schedule.daysOverdue > 0) add(1, `Fin prévue dépassée de ${i.schedule.daysOverdue} jours.`);
      break;
    }
    case 'budget': {
      if (i.budget.spentPercent !== null) {
        if (i.budget.spentPercent >= t.redSpentPercent) add(2, `Budget consommé : ${i.budget.spentPercent} % du prévu.`);
        else if (i.budget.spentPercent >= t.amberSpentPercent) add(1, `Budget consommé : ${i.budget.spentPercent} % du prévu.`);
      }
      if (i.budget.committedPercent !== null) {
        if (i.budget.committedPercent >= t.redCommittedPercent) add(2, `Budget engagé : ${i.budget.committedPercent} % du prévu.`);
        else if (i.budget.committedPercent >= t.amberCommittedPercent) add(1, `Budget engagé : ${i.budget.committedPercent} % du prévu.`);
      }
      break;
    }
    case 'risks': {
      if (i.risks.critical >= 1) add(2, `${i.risks.critical} risque(s) critique(s) ouvert(s).`);
      else if (i.risks.high >= 1) add(1, `${i.risks.high} risque(s) élevé(s) ouvert(s).`);
      if (i.risks.overdueActions >= t.redOverdueActions) add(2, `${i.risks.overdueActions} action(s) de risque en retard.`);
      else if (i.risks.overdueActions >= t.amberOverdueActions) add(1, `${i.risks.overdueActions} action(s) de risque en retard.`);
      break;
    }
    case 'decisions': {
      if (i.decisions.pending >= t.redPending || i.decisions.oldestDays >= t.redAgeDays)
        add(2, `${i.decisions.pending} décision(s) en attente (la plus ancienne : ${i.decisions.oldestDays} jours).`);
      else if (i.decisions.pending >= t.amberPending && i.decisions.oldestDays >= t.amberAgeDays)
        add(1, `${i.decisions.pending} décision(s) en attente depuis ${i.decisions.oldestDays} jours.`);
      break;
    }
    case 'communication': {
      if (i.communication.late >= t.redLate) add(2, `${i.communication.late} communication(s) en retard.`);
      else if (i.communication.late >= t.amberLate) add(1, `${i.communication.late} communication(s) en retard.`);
      if (i.communication.coverage !== null) {
        if (i.communication.coverage < t.redCoverage) add(2, `Couverture de la communication : ${i.communication.coverage} %.`);
        else if (i.communication.coverage < t.amberCoverage) add(1, `Couverture de la communication : ${i.communication.coverage} %.`);
      }
      break;
    }
    case 'stakeholders': {
      if (i.stakeholders.atRisk >= t.redAtRisk) add(2, `${i.stakeholders.atRisk} partie(s) prenante(s) clé(s) réservée(s) ou opposée(s).`);
      else if (i.stakeholders.atRisk >= t.amberAtRisk)
        add(1, `${i.stakeholders.atRisk} partie(s) prenante(s) clé(s) réservée(s) ou opposée(s).`);
      break;
    }
    case 'resources': {
      if (i.resources.overloaded >= t.redOverloaded) add(2, `${i.resources.overloaded} personne(s) en surcharge.`);
      else if (i.resources.overloaded >= t.amberOverloaded) add(1, `${i.resources.overloaded} personne(s) en surcharge.`);
      break;
    }
    default:
      return null;
  }
  const score = tiers.reduce((m, x) => Math.max(m, x.score), 0);
  return {
    status: score === 2 ? 'red' : score === 1 ? 'amber' : 'green',
    reasons: tiers.filter((x) => x.score === score && score > 0).map((x) => x.reason),
  };
}
