/** Durée lisible en français, arrondie à l'unité supérieure (ex. « 30 secondes »). */
export function formatDuration(ms) {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `${s} seconde${s > 1 ? 's' : ''}`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} minute${m > 1 ? 's' : ''}`;
  const h = Math.ceil(m / 60);
  return `${h} heure${h > 1 ? 's' : ''}`;
}
