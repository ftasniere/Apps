import { badge } from './badge.js';
import { HEALTH, PRIORITIES, STATUSES, labelOf } from '../../modules/projects/project-model.js';

const STATUS_TONE = {
  idea: 'neutral',
  study: 'info',
  validation: 'info',
  launched: 'info',
  in_progress: 'success',
  paused: 'warning',
  at_risk: 'danger',
  closed: 'neutral',
  cancelled: 'neutral',
  archived: 'neutral',
};
const PRIORITY_TONE = { low: 'neutral', medium: 'info', high: 'warning', critical: 'danger' };
const HEALTH_TONE = { green: 'success', amber: 'warning', red: 'danger' };

// Le niveau est toujours exprimé en texte (jamais par la couleur seule).
export const statusBadge = (code) => badge({ label: labelOf(STATUSES, code), tone: STATUS_TONE[code] ?? 'neutral' });
export const priorityBadge = (code) => badge({ label: `Priorité : ${labelOf(PRIORITIES, code)}`, tone: PRIORITY_TONE[code] ?? 'neutral' });
export const healthBadge = (code) => badge({ label: `Santé : ${labelOf(HEALTH, code)}`, tone: HEALTH_TONE[code] ?? 'neutral' });
