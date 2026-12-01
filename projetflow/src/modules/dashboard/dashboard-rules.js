/** Seuils des tableaux de bord et notifications (valeurs par défaut en code, jamais de donnée métier). */
export const WEATHER_STALE_DAYS = 35;
export const PREPARE_DAYS = 7;
export const REVIEW_WAIT_DAYS = 14;
export const ACTIVE_PROJECT_STATUSES = Object.freeze(['launched', 'in_progress', 'at_risk']);

const DAY = 86_400_000;
export const day = (iso) => String(iso ?? '').slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${day(to)}T00:00:00Z`) - Date.parse(`${day(from)}T00:00:00Z`)) / DAY);

/** Document « en retard » : expiré, ou en attente de revue ou de validation depuis plus de `REVIEW_WAIT_DAYS` jours. */
export function isDocumentLate(doc, today) {
  if (doc.deletedAt) return false;
  if (doc.expiresAt && doc.expiresAt < today && ['validated', 'published'].includes(doc.status)) return true;
  return ['in_review', 'to_validate'].includes(doc.status) && daysBetween(day(doc.updatedAt), today) > REVIEW_WAIT_DAYS;
}
