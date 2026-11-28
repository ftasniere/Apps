/** Aides communes des services de gouvernance. */
import { AppError } from '../../core/errors.js';

export const validationError = (errors, subject = 'L’élément') =>
  new AppError('E_VALIDATION', `${subject} contient des erreurs : ${Object.values(errors).join(' ')}`, { details: { errors } });
export const notFound = (what = 'Élément') => new AppError('E_NOT_FOUND', `${what} introuvable.`);
export const lockedProject = () => new AppError('E_LOCKED', 'Un projet archivé n’est plus modifiable.');
export const lockedDecision = () => new AppError('E_LOCKED', 'Une décision validée n’est plus modifiable : créez une nouvelle version.');
export const trimmed = (v) => (typeof v === 'string' ? v.trim() : v);
export const clone = (v) => (v === undefined ? v : structuredClone(v));

/** Retire les clés `undefined` (une valeur effacée ne doit pas laisser de trace dans le JSON). */
export function strip(entity) {
  for (const key of Object.keys(entity)) if (entity[key] === undefined) delete entity[key];
  return entity;
}

/** Copie les champs autorisés, texte nettoyé ; les chaînes vides deviennent `undefined` pour les champs facultatifs. */
export function pick(input, fields, optional = []) {
  const out = {};
  for (const key of fields) if (input[key] !== undefined) out[key] = trimmed(input[key]);
  for (const key of optional) if (key in out && (out[key] === '' || out[key] === null)) out[key] = undefined;
  return out;
}

export const isoDay = (now) => new Date(now()).toISOString().slice(0, 10);
