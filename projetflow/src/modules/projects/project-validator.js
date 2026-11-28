/**
 * Validation d'un projet avant enregistrement. Retourne les erreurs par champ (chemin pointé), en français.
 * Le fichier src/data/schemas/projects.schema.json documente le même modèle (cohérence vérifiée par test).
 */
import { PHASES, PRIORITIES, HEALTH, STATUSES, VISIBILITIES, codesOf, normalizeText } from './project-model.js';

export const PROJECT_REQUIRED_FIELDS = Object.freeze(['code', 'name', 'status', 'priority', 'managerId']);
const MAX = { name: 120, description: 5000, text: 500, role: 60, scope: 5000 };
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,31}$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export function isIsoDate(value) {
  const m = typeof value === 'string' ? DATE_PATTERN.exec(value) : null;
  if (!m) return false;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.getUTCFullYear() === Number(m[1]) && date.getUTCMonth() === Number(m[2]) - 1 && date.getUTCDate() === Number(m[3]);
}

const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const isText = (v) => typeof v === 'string';

/**
 * @param {object} project
 * @param {{ resourceIds?: Set<string>, customFields?: object[], otherCodes?: string[] }} [context]
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
export function validateProject(project, { resourceIds = new Set(), customFields = [], otherCodes = [] } = {}) {
  const errors = {};
  const fail = (path, message) => {
    errors[path] ??= message;
  };
  const p = project ?? {};

  for (const field of PROJECT_REQUIRED_FIELDS) if (blank(p[field])) fail(field, 'Ce champ est obligatoire.');

  if (!blank(p.name) && String(p.name).length > MAX.name) fail('name', `Le nom ne doit pas dépasser ${MAX.name} caractères.`);
  if (!blank(p.description) && String(p.description).length > MAX.description)
    fail('description', `La description ne doit pas dépasser ${MAX.description} caractères.`);
  if (!blank(p.code)) {
    if (!CODE_PATTERN.test(p.code))
      fail('code', 'Le code doit comporter 2 à 32 caractères (lettres, chiffres, point, tiret, souligné) sans espace.');
    else if (otherCodes.some((c) => normalizeText(c) === normalizeText(p.code)))
      fail('code', 'Ce code est déjà utilisé par un autre projet.');
  }

  for (const [field, items, label] of [
    ['status', STATUSES, 'statut'],
    ['priority', PRIORITIES, 'priorité'],
    ['health', HEALTH, 'santé'],
    ['phase', PHASES, 'phase'],
    ['visibility', VISIBILITIES, 'visibilité'],
  ]) {
    if (!blank(p[field]) && !codesOf(items).includes(p[field])) fail(field, `Valeur non autorisée pour ${label}.`);
  }

  if (p.progress !== undefined && (!Number.isInteger(p.progress) || p.progress < 0 || p.progress > 100))
    fail('progress', 'L’avancement doit être un entier de 0 à 100.');

  // Dates
  for (const field of ['plannedStart', 'plannedEnd', 'actualStart', 'actualEnd']) {
    if (!blank(p[field]) && !isIsoDate(p[field])) fail(field, 'Date invalide : format attendu AAAA-MM-JJ.');
  }
  for (const [start, end] of [
    ['plannedStart', 'plannedEnd'],
    ['actualStart', 'actualEnd'],
  ]) {
    if (isIsoDate(p[start]) && isIsoDate(p[end]) && p[start] > p[end])
      fail(end, 'La date de fin ne peut pas être antérieure à la date de début.');
  }

  // Budget : centimes entiers ≥ 0, même devise partout
  const currencies = new Set();
  for (const key of ['planned', 'committed', 'spent']) {
    const money = p.budget?.[key];
    if (money === undefined || money === null) continue;
    if (!Number.isInteger(money.amountMinor) || money.amountMinor < 0)
      fail(`budget.${key}`, 'Le montant doit être un nombre positif ou nul (en centimes).');
    else if (!CURRENCY_PATTERN.test(money.currency ?? ''))
      fail(`budget.${key}`, 'La devise doit être un code à 3 lettres majuscules (ex. EUR).');
    else if (currencies.size && !currencies.has(money.currency))
      fail(`budget.${key}`, 'Tous les montants d’un projet doivent être dans la même devise.');
    if (CURRENCY_PATTERN.test(money.currency ?? '')) currencies.add(money.currency);
  }

  // Personnes (références par identifiant)
  if (!blank(p.managerId) && !resourceIds.has(p.managerId)) fail('managerId', 'Chef de projet introuvable.');
  if (!blank(p.sponsorId) && !resourceIds.has(p.sponsorId)) fail('sponsorId', 'Sponsor introuvable.');
  if (p.team !== undefined) {
    if (!Array.isArray(p.team)) fail('team', 'L’équipe doit être une liste.');
    else {
      const seen = new Set();
      p.team.forEach((member, i) => {
        if (!resourceIds.has(member?.resourceId)) fail(`team.${i}.resourceId`, 'Membre introuvable.');
        else if (seen.has(member.resourceId)) fail(`team.${i}.resourceId`, 'Cette personne est déjà dans l’équipe.');
        seen.add(member?.resourceId);
        if (!blank(member?.role) && String(member.role).length > MAX.role)
          fail(`team.${i}.role`, `Le rôle ne doit pas dépasser ${MAX.role} caractères.`);
      });
    }
  }

  // Cadrage
  for (const field of ['objectives', 'benefits', 'exclusions']) {
    if (p[field] === undefined) continue;
    if (!Array.isArray(p[field])) fail(field, 'Ce champ doit être une liste de textes.');
    else
      p[field].forEach((item, i) =>
        !isText(item) || blank(item)
          ? fail(`${field}.${i}`, 'Un élément ne peut pas être vide.')
          : item.length > MAX.text && fail(`${field}.${i}`, `Maximum ${MAX.text} caractères.`),
      );
  }
  if (!blank(p.scope) && String(p.scope).length > MAX.scope) fail('scope', `Le périmètre ne doit pas dépasser ${MAX.scope} caractères.`);
  if (p.deliverables !== undefined) {
    if (!Array.isArray(p.deliverables)) fail('deliverables', 'Les livrables doivent former une liste.');
    else
      p.deliverables.forEach((d, i) => {
        if (blank(d?.name)) fail(`deliverables.${i}.name`, 'Le nom du livrable est obligatoire.');
        if (!blank(d?.dueDate) && !isIsoDate(d.dueDate)) fail(`deliverables.${i}.dueDate`, 'Date invalide : format attendu AAAA-MM-JJ.');
      });
  }
  if (p.acceptanceCriteria !== undefined) {
    if (!Array.isArray(p.acceptanceCriteria)) fail('acceptanceCriteria', 'Les critères doivent former une liste.');
    else
      p.acceptanceCriteria.forEach((c, i) => blank(c?.text) && fail(`acceptanceCriteria.${i}.text`, 'Le critère ne peut pas être vide.'));
  }

  // Champs personnalisés définis par l'Administrateur
  const values = p.custom ?? {};
  const known = new Map(customFields.map((d) => [d.key, d]));
  for (const def of customFields.filter((d) => d.active !== false)) {
    const value = values[def.key];
    const path = `custom.${def.key}`;
    if (blank(value)) {
      if (def.required) fail(path, `${def.label} : ce champ est obligatoire.`);
      continue;
    }
    if (def.type === 'text' && (!isText(value) || value.length > MAX.text))
      fail(path, `${def.label} : texte de ${MAX.text} caractères maximum.`);
    if (def.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) fail(path, `${def.label} : nombre attendu.`);
    if (def.type === 'date' && !isIsoDate(value)) fail(path, `${def.label} : date invalide, format attendu AAAA-MM-JJ.`);
    if (def.type === 'list' && !(def.options ?? []).includes(value)) fail(path, `${def.label} : valeur non autorisée.`);
  }
  for (const key of Object.keys(values)) if (!known.has(key)) fail(`custom.${key}`, `Champ personnalisé inconnu : ${key}.`);

  return { valid: Object.keys(errors).length === 0, errors };
}
