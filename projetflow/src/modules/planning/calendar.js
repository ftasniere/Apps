/**
 * Calendrier ouvré (lundi–vendredi moins les jours fériés) et arithmétique de dates.
 * Les dates sont manipulées en « jours d'époque » (entiers, UTC) : aucun fuseau horaire, aucun piège d'heure d'été.
 * Une durée est un nombre de jours ouvrés, bornes comprises : début lundi + 5 jours → fin vendredi.
 */
const MS_DAY = 86_400_000;
const SAFETY = 4000; // garde-fou contre un calendrier sans jour ouvré exploitable

export function toDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) throw new Error(`Date invalide : « ${iso} » (format attendu AAAA-MM-JJ).`);
  const time = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const check = new Date(time);
  if (check.getUTCFullYear() !== Number(m[1]) || check.getUTCMonth() !== Number(m[2]) - 1 || check.getUTCDate() !== Number(m[3]))
    throw new Error(`Date invalide : « ${iso} » (le jour n’existe pas).`);
  return time / MS_DAY;
}

export const toIso = (day) => new Date(day * MS_DAY).toISOString().slice(0, 10);

/** 0 = dimanche … 6 = samedi (le 1er janvier 1970 était un jeudi). */
const weekday = (day) => (((day + 4) % 7) + 7) % 7;

/**
 * @param {{ weekdays?: number[], holidays?: number[] }} [options] jours ouvrés (0 = dimanche) ; jours fériés en jours d'époque
 */
export function createCalendar({ weekdays = [1, 2, 3, 4, 5], holidays = [] } = {}) {
  if (!weekdays.length) throw new Error('Le calendrier doit comporter au moins un jour ouvré.');
  const working = new Set(weekdays);
  const perWeek = working.size;
  // Fériés réellement retranchés : ceux qui tombent un jour normalement ouvré, triés, sans doublon.
  const off = [...new Set(holidays)].filter((d) => working.has(weekday(d))).sort((a, b) => a - b);
  const holidaySet = new Set(off);

  const isWorking = (day) => working.has(weekday(day)) && !holidaySet.has(day);

  function nextWorking(day) {
    let d = day;
    for (let i = 0; !isWorking(d); i += 1) {
      if (i > SAFETY) throw new Error('Aucun jour ouvré trouvé : calendrier invalide.');
      d += 1;
    }
    return d;
  }
  function prevWorking(day) {
    let d = day;
    for (let i = 0; !isWorking(d); i += 1) {
      if (i > SAFETY) throw new Error('Aucun jour ouvré trouvé : calendrier invalide.');
      d -= 1;
    }
    return d;
  }

  /** Décale de `n` jours ouvrés (négatif = vers le passé) à partir du jour ouvré le plus proche dans le sens du décalage. */
  function shift(day, n) {
    let d = n >= 0 ? nextWorking(day) : prevWorking(day);
    const step = n >= 0 ? 1 : -1;
    for (let left = Math.abs(n); left > 0;) {
      d += step;
      if (isWorking(d)) left -= 1;
    }
    return d;
  }

  const endFromStart = (start, duration) => shift(nextWorking(start), Math.max(0, duration - 1));
  const startFromEnd = (end, duration) => shift(prevWorking(end), -Math.max(0, duration - 1));

  // Rang ordinal d'un jour = nombre de jours ouvrés depuis le 01/01/1970 inclus.
  function ordinal(day) {
    if (day < 0) return 0;
    const n = day + 1;
    let count = Math.floor(n / 7) * perWeek;
    for (let d = day - (n % 7) + 1; d <= day; d += 1) if (working.has(weekday(d))) count += 1;
    let lo = 0;
    let hi = off.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (off[mid] <= day) lo = mid + 1;
      else hi = mid;
    }
    return count - lo;
  }

  return {
    isWorking,
    nextWorking,
    prevWorking,
    shift,
    endFromStart,
    startFromEnd,
    /** Nombre de jours ouvrés à parcourir pour aller de `a` à `b` (négatif si `b` précède `a`). */
    diff: (a, b) => ordinal(b) - ordinal(a),
    /** Nombre de jours ouvrés dans [a, b], bornes comprises. */
    countWorking: (a, b) => (b < a ? 0 : ordinal(b) - ordinal(a - 1)),
  };
}
