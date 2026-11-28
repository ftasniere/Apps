/** Validation des tâches, phases et jalons avant enregistrement (erreurs par champ, en français). */
import { isIsoDate } from '../projects/project-validator.js';
import { codesOf } from '../projects/project-model.js';
import { CONSTRAINTS, MAX_DURATION_DAYS, MODES, PRIORITIES, constraintNeedsDate } from './task-model.js';

const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/**
 * @param {object} task
 * @param {{ resourceIds?: Set<string>, statusCodes?: Set<string>, phaseIds?: Set<string> }} [context]
 */
export function validateTask(task, { resourceIds = new Set(), statusCodes, phaseIds = new Set() } = {}) {
  const errors = {};
  const fail = (path, message) => {
    errors[path] ??= message;
  };
  const t = task ?? {};

  if (blank(t.projectId)) fail('projectId', 'Le projet est obligatoire.');
  if (blank(t.name)) fail('name', 'Le nom est obligatoire.');
  else if (String(t.name).length > 120) fail('name', 'Le nom ne doit pas dépasser 120 caractères.');
  if (!['task', 'phase'].includes(t.kind ?? 'task')) fail('kind', 'Type invalide (tâche ou phase).');

  if (t.kind === 'phase') {
    if (!blank(t.parentId)) fail('parentId', 'Une phase ne peut pas être rattachée à une autre phase.');
    if (t.dependencies?.length) fail('dependencies', 'Une phase n’a pas de dépendances : elles portent sur ses tâches.');
    return { valid: Object.keys(errors).length === 0, errors };
  }

  if (!Number.isInteger(t.durationDays) || t.durationDays < 1 || t.durationDays > MAX_DURATION_DAYS)
    fail('durationDays', `La durée doit être un nombre entier de jours ouvrés (1 à ${MAX_DURATION_DAYS}).`);
  if (!Number.isInteger(t.progress ?? 0) || (t.progress ?? 0) < 0 || (t.progress ?? 0) > 100)
    fail('progress', 'L’avancement doit être un entier de 0 à 100.');
  if (!blank(t.priority) && !codesOf(PRIORITIES).includes(t.priority)) fail('priority', 'Priorité non autorisée.');
  if (!blank(t.mode) && !MODES.some((m) => m.code === t.mode)) fail('mode', 'Mode non autorisé (automatique ou manuel).');
  if (statusCodes && !blank(t.status) && !statusCodes.has(t.status)) fail('status', 'Statut absent du workflow.');

  for (const field of ['start', 'end', 'actualStart', 'actualEnd'])
    if (!blank(t[field]) && !isIsoDate(t[field])) fail(field, 'Date invalide : format attendu AAAA-MM-JJ.');
  if (isIsoDate(t.start) && isIsoDate(t.end) && t.start > t.end)
    fail('end', 'La date de fin ne peut pas être antérieure à la date de début.');
  if (isIsoDate(t.actualStart) && isIsoDate(t.actualEnd) && t.actualStart > t.actualEnd)
    fail('actualEnd', 'La fin réelle ne peut pas être antérieure au début réel.');
  if (t.mode === 'manual' && blank(t.start)) fail('start', 'Le début est obligatoire pour une tâche en mode manuel.');

  if (t.constraint) {
    if (!CONSTRAINTS.some((c) => c.code === t.constraint.type)) fail('constraint.type', 'Type de contrainte non autorisé.');
    else if (constraintNeedsDate(t.constraint.type) && !isIsoDate(t.constraint.date))
      fail('constraint.date', 'Cette contrainte exige une date valide (AAAA-MM-JJ).');
  }

  if (!blank(t.assigneeId) && !resourceIds.has(t.assigneeId)) fail('assigneeId', 'Responsable introuvable.');
  if (!blank(t.parentId) && !phaseIds.has(t.parentId)) fail('parentId', 'La phase parente est introuvable.');
  if (t.labels !== undefined) {
    if (!Array.isArray(t.labels) || t.labels.length > 10) fail('labels', 'Au plus 10 étiquettes.');
    else
      t.labels.forEach(
        (l, i) => (typeof l !== 'string' || !l.trim() || l.length > 30) && fail(`labels.${i}`, 'Étiquette de 1 à 30 caractères.'),
      );
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateMilestone(m, { resourceIds = new Set(), statusCodes, phaseIds = new Set() } = {}) {
  const errors = {};
  const fail = (path, message) => {
    errors[path] ??= message;
  };
  if (blank(m.projectId)) fail('projectId', 'Le projet est obligatoire.');
  if (blank(m.name)) fail('name', 'Le nom est obligatoire.');
  else if (String(m.name).length > 120) fail('name', 'Le nom ne doit pas dépasser 120 caractères.');
  if (!blank(m.date) && !isIsoDate(m.date)) fail('date', 'Date invalide : format attendu AAAA-MM-JJ.');
  if (m.mode === 'manual' && blank(m.date)) fail('date', 'La date est obligatoire pour un jalon en mode manuel.');
  if (statusCodes && !blank(m.status) && !statusCodes.has(m.status)) fail('status', 'Statut absent du workflow.');
  if (!blank(m.ownerId) && !resourceIds.has(m.ownerId)) fail('ownerId', 'Responsable introuvable.');
  if (!blank(m.phaseId) && !phaseIds.has(m.phaseId)) fail('phaseId', 'La phase est introuvable.');
  if (m.constraint && constraintNeedsDate(m.constraint.type) && !isIsoDate(m.constraint.date))
    fail('constraint.date', 'Cette contrainte exige une date valide (AAAA-MM-JJ).');
  return { valid: Object.keys(errors).length === 0, errors };
}
