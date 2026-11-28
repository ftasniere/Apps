/** Modèle risque / opportunité et actions : listes de référence et validation (pures). */
import { fitsScale, criticality } from './risk-matrix.js';

const freeze = (items) => Object.freeze(items.map((i) => Object.freeze(i)));

export const STRATEGIES = freeze([
  { code: 'avoid', label: 'Éviter', kinds: ['risk'] },
  { code: 'mitigate', label: 'Réduire', kinds: ['risk'] },
  { code: 'transfer', label: 'Transférer', kinds: ['risk'] },
  { code: 'accept', label: 'Accepter', kinds: ['risk', 'opportunity'] },
  { code: 'exploit', label: 'Exploiter', kinds: ['opportunity'] },
  { code: 'share', label: 'Partager', kinds: ['opportunity'] },
]);
export const KINDS = freeze([
  { code: 'risk', label: 'Risque' },
  { code: 'opportunity', label: 'Opportunité' },
]);
export const RISK_STATUSES = freeze([
  { code: 'open', label: 'Ouvert' },
  { code: 'in_progress', label: 'En traitement' },
  { code: 'occurred', label: 'Survenu' },
  { code: 'closed', label: 'Clos' },
]);
export const ACTION_STATUSES = freeze([
  { code: 'todo', label: 'À faire' },
  { code: 'in_progress', label: 'En cours' },
  { code: 'done', label: 'Terminée' },
  { code: 'cancelled', label: 'Annulée' },
]);

const ORDER = { risk: ['avoid', 'mitigate', 'transfer', 'accept'], opportunity: ['exploit', 'share', 'accept'] };
export const strategiesFor = (kind) => (ORDER[kind] ?? []).map((code) => STRATEGIES.find((s) => s.code === code));

export function isIsoDate(value) {
  if (typeof value !== 'string' || !new RegExp('^\\d{4}-\\d{2}-\\d{2}$').test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

const knownOwner = (ctx, id) => !ctx.resourceIds || ctx.resourceIds.has(id);
const done = (errors) => ({ valid: Object.keys(errors).length === 0, errors });

export function validateAction(action, ctx = {}) {
  const errors = {};
  if (!String(action?.title ?? '').trim()) errors.title = 'Le titre de l’action est obligatoire.';
  if (!action?.ownerId) errors.ownerId = 'Le responsable de l’action est obligatoire.';
  else if (!knownOwner(ctx, action.ownerId)) errors.ownerId = 'Responsable introuvable.';
  if (!action?.dueDate) errors.dueDate = 'La date d’échéance est obligatoire.';
  else if (!isIsoDate(action.dueDate)) errors.dueDate = 'Date d’échéance invalide (AAAA-MM-JJ).';
  if (!ACTION_STATUSES.some((s) => s.code === action?.status)) errors.status = 'Statut d’action inconnu.';
  return done(errors);
}

export function validateRisk(risk, ctx) {
  const errors = {};
  const matrix = ctx.matrix;
  if (!risk.projectId) errors.projectId = 'Le projet est obligatoire.';
  const title = String(risk.title ?? '').trim();
  if (!title || title.length > 120) errors.title = 'Le titre est obligatoire (120 caractères maximum).';
  if (!KINDS.some((k) => k.code === risk.kind)) errors.kind = 'Type inconnu (risque ou opportunité).';
  if (!Number.isInteger(risk.probability) || risk.probability < 1 || risk.probability > matrix.probability.length)
    errors.probability = 'Probabilité hors échelle.';
  if (!Number.isInteger(risk.impact) || risk.impact < 1 || risk.impact > matrix.impact.length) errors.impact = 'Impact hors échelle.';
  if (
    !errors.probability &&
    !errors.impact &&
    risk.criticality !== undefined &&
    risk.criticality !== criticality(risk.probability, risk.impact)
  ) {
    errors.criticality = 'La criticité doit valoir probabilité × impact.';
  }
  if (risk.strategy !== undefined && !errors.kind && !strategiesFor(risk.kind).some((s) => s.code === risk.strategy))
    errors.strategy = 'Stratégie incompatible avec ce type.';
  if (!RISK_STATUSES.some((s) => s.code === risk.status)) errors.status = 'Statut inconnu.';
  if (risk.ownerId && !knownOwner(ctx, risk.ownerId)) errors.ownerId = 'Responsable introuvable.';
  if (risk.reviewDate && !isIsoDate(risk.reviewDate)) errors.reviewDate = 'Date de revue invalide (AAAA-MM-JJ).';
  if (risk.residual && !fitsScale(matrix, risk.residual.probability, risk.residual.impact))
    errors.residual = 'Risque résiduel hors échelle.';
  if (risk.status === 'closed' && !String(risk.closureReason ?? '').trim()) errors.closureReason = 'Le motif de clôture est obligatoire.';
  if (risk.actions !== undefined && !Array.isArray(risk.actions)) errors.actions = 'Liste d’actions invalide.';
  else
    (risk.actions ?? []).forEach((a, i) => {
      for (const [key, message] of Object.entries(validateAction(a, ctx).errors)) errors[`actions.${i}.${key}`] = message;
    });
  return done(errors);
}
