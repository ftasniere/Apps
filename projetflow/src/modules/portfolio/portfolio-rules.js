/** Validation des éléments du portefeuille (fonctions PURES : un objet d'erreurs par champ, vide si valide). */
import { STATUSES } from '../projects/project-model.js';

const text = (v, max = 80) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export function validatePortfolio(p, ctx = {}) {
  const errors = {};
  if (!text(p.name)) errors.name = 'Le nom est obligatoire (80 caractères maximum).';
  if (p.ownerId && ctx.resourceIds && !ctx.resourceIds.has(p.ownerId)) errors.ownerId = 'Responsable introuvable.';
  if (p.year !== undefined && !int(p.year, 1990, 2100)) errors.year = 'Année invalide.';
  if (p.status !== undefined && !['active', 'archived'].includes(p.status)) errors.status = 'Statut inconnu.';
  return errors;
}

export function validateProgram(p, ctx = {}) {
  const errors = {};
  if (!text(p.name)) errors.name = 'Le nom est obligatoire (80 caractères maximum).';
  if (!p.portfolioId || !(ctx.portfolios ?? []).some((x) => x.id === p.portfolioId))
    errors.portfolioId = 'Le portefeuille est obligatoire.';
  if (p.ownerId && ctx.resourceIds && !ctx.resourceIds.has(p.ownerId)) errors.ownerId = 'Responsable introuvable.';
  return errors;
}

export function validateInitiative(i, ctx = {}) {
  const errors = {};
  if (!text(i.name)) errors.name = 'Le nom est obligatoire (80 caractères maximum).';
  if (!i.programId || !(ctx.programs ?? []).some((x) => x.id === i.programId)) errors.programId = 'Le programme est obligatoire.';
  return errors;
}

export const validateDirection = (d) => (text(d.name) ? {} : { name: 'Le nom est obligatoire (80 caractères maximum).' });

export function validateObjective(o) {
  const errors = {};
  if (!text(o.label, 120)) errors.label = 'Le libellé est obligatoire (120 caractères maximum).';
  if (!int(o.weight, 1, 10)) errors.weight = 'Le poids est un entier de 1 à 10.';
  return errors;
}

/** Rattachement d'un projet (un seul par projet) : cohérence portefeuille → programme → initiative, référentiels actifs, scores 1–5. */
export function validateEntry(e, ctx = {}) {
  const errors = {};
  const portfolio = (ctx.portfolios ?? []).find((x) => x.id === e.portfolioId);
  if (!e.portfolioId) errors.portfolioId = 'Le portefeuille est obligatoire.';
  else if (!portfolio) errors.portfolioId = 'Portefeuille introuvable.';
  else if (portfolio.status === 'archived') errors.portfolioId = 'Ce portefeuille est archivé.';
  const program = e.programId ? (ctx.programs ?? []).find((x) => x.id === e.programId) : undefined;
  if (e.programId && !program) errors.programId = 'Programme introuvable.';
  else if (program && program.portfolioId !== e.portfolioId) errors.programId = 'Ce programme n’appartient pas au portefeuille choisi.';
  if (e.initiativeId) {
    const initiative = (ctx.initiatives ?? []).find((x) => x.id === e.initiativeId);
    if (!e.programId) errors.initiativeId = 'Une initiative exige de choisir son programme.';
    else if (!initiative || initiative.programId !== e.programId)
      errors.initiativeId = 'Cette initiative n’appartient pas au programme choisi.';
  }
  if (e.directionId && !(ctx.directions ?? []).some((x) => x.id === e.directionId && x.active !== false))
    errors.directionId = 'Direction introuvable ou archivée.';
  const objectives = e.objectiveIds ?? [];
  if (!Array.isArray(objectives)) errors.objectiveIds = 'Liste d’objectifs invalide.';
  else if (new Set(objectives).size !== objectives.length) errors.objectiveIds = 'Un objectif ne peut être choisi qu’une fois.';
  else if (objectives.some((id) => !(ctx.objectives ?? []).some((o) => o.id === id && o.active !== false)))
    errors.objectiveIds = 'Objectif stratégique introuvable ou archivé.';
  for (const key of ['value', 'complexity', 'urgency']) {
    const v = e.scores?.[key];
    if (v !== undefined && !int(v, 1, 5)) errors[`scores.${key}`] = 'Score entier de 1 à 5.';
  }
  return errors;
}

const CRITERIA_KEYS = [
  'text',
  'portfolioId',
  'programId',
  'directionId',
  'year',
  'statuses',
  'managerId',
  'riskLevels',
  'objectiveId',
  'unlinked',
];
const LEVEL_CODE = new RegExp('^(none|[a-z][a-z0-9_]*)$');

export function validateCriteria(c = {}) {
  const errors = {};
  for (const key of Object.keys(c)) if (!CRITERIA_KEYS.includes(key)) errors[key] = 'Critère inconnu.';
  if (c.year !== undefined && !int(c.year, 1990, 2100)) errors.year = 'Année invalide.';
  if (c.statuses !== undefined && (!Array.isArray(c.statuses) || c.statuses.some((s) => !STATUSES.some((x) => x.code === s))))
    errors.statuses = 'Statut inconnu.';
  if (c.riskLevels !== undefined && (!Array.isArray(c.riskLevels) || c.riskLevels.some((l) => !LEVEL_CODE.test(l))))
    errors.riskLevels = 'Niveau de risque invalide.';
  return errors;
}

export function validateView(v) {
  const errors = {};
  if (!text(v.name, 60)) errors.name = 'Le nom est obligatoire (60 caractères maximum).';
  if (!['portfolio', 'reports'].includes(v.kind)) errors.kind = 'Type de vue inconnu.';
  const bad = Object.values(validateCriteria(v.criteria ?? {}));
  if (bad.length) errors.criteria = bad.join(' ');
  if (v.shared !== undefined && typeof v.shared !== 'boolean') errors.shared = 'Valeur oui/non attendue.';
  return errors;
}
