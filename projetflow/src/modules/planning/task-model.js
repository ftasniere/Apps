/** Modèle des tâches : listes de référence (libellés français). Aucune donnée de projet n'est codée ici. */
import { PRIORITIES } from '../projects/project-model.js';

export { PRIORITIES };
export const KINDS = Object.freeze(['task', 'phase']);
export const MODES = Object.freeze([
  { code: 'auto', label: 'Automatique (calculée)' },
  { code: 'manual', label: 'Manuelle (dates fixes)' },
]);
export const CONSTRAINTS = Object.freeze([
  { code: 'asap', label: 'Dès que possible' },
  { code: 'snet', label: 'Début au plus tôt le…' },
  { code: 'fnlt', label: 'Fin au plus tard le…' },
  { code: 'mso', label: 'Début impératif le…' },
]);
export const DEPENDENCY_LABELS = Object.freeze({ FS: 'Fin → Début', SS: 'Début → Début', FF: 'Fin → Fin', SF: 'Début → Fin' });
export const MAX_DURATION_DAYS = 5000;

export const constraintNeedsDate = (type) => type !== undefined && type !== 'asap';
