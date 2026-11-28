import { normalizeText } from '../../core/text.js';

/** Modèle projet : listes de référence, montants, codes, comparaison. Aucune donnée métier codée en dur hors énumérations. */

const list = (items) => Object.freeze(items.map((item, index) => Object.freeze({ ...item, rank: index })));

export const STATUSES = list([
  { code: 'idea', label: 'Idée' },
  { code: 'study', label: 'Étude' },
  { code: 'validation', label: 'Validation' },
  { code: 'launched', label: 'Lancé' },
  { code: 'in_progress', label: 'En cours' },
  { code: 'paused', label: 'En pause' },
  { code: 'at_risk', label: 'En risque' },
  { code: 'closed', label: 'Clôturé' },
  { code: 'cancelled', label: 'Annulé' },
  { code: 'archived', label: 'Archivé' },
]);
export const PRIORITIES = list([
  { code: 'low', label: 'Faible' },
  { code: 'medium', label: 'Moyenne' },
  { code: 'high', label: 'Haute' },
  { code: 'critical', label: 'Critique' },
]);
export const HEALTH = list([
  { code: 'green', label: 'Vert' },
  { code: 'amber', label: 'Orange' },
  { code: 'red', label: 'Rouge' },
]);
export const PHASES = list([
  { code: 'start', label: 'Démarrage' },
  { code: 'initiation', label: 'Initialisation' },
  { code: 'execution', label: 'Réalisation' },
  { code: 'closing', label: 'Clôture' },
]);
export const VISIBILITIES = list([
  { code: 'all', label: 'Tous les profils' },
  { code: 'managers', label: 'Gestionnaires et administrateurs' },
]);

export const CLOSED_STATUSES = Object.freeze(new Set(['closed', 'cancelled', 'archived']));
export const isClosed = (status) => CLOSED_STATUSES.has(status);
export const labelOf = (items, code) => items.find((i) => i.code === code)?.label ?? code ?? '—';
export const codesOf = (items) => items.map((i) => i.code);

export { normalizeText };

/**
 * Saisie d'un montant (« 1 250,50 », « 1250.5 ») → centimes entiers, sans flottant. NaN si invalide.
 */
export function parseAmount(text) {
  const clean = String(text ?? '').replace(new RegExp('[\\s\\u00a0\\u202f]', 'g'), '');
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(clean);
  if (!match) return NaN;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || 0);
}

/** Centimes → saisie décimale française (« 1250,50 »). */
export const toDecimal = (amountMinor) => {
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
};

export function formatMoney(money) {
  if (!money || !Number.isInteger(money.amountMinor)) return '—';
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: money.currency }).format(money.amountMinor / 100);
  } catch {
    return `${toDecimal(money.amountMinor)} ${money.currency}`;
  }
}

/** Prochain code « PRJ-AAAA-NNN » de l'année (les codes saisis librement sont ignorés). */
export function suggestCode(projects, year = new Date().getFullYear()) {
  const pattern = new RegExp(`^PRJ-${year}-(\\d+)$`, 'i');
  const max = projects.reduce((highest, p) => Math.max(highest, Number(pattern.exec(p.code ?? '')?.[1] ?? 0)), 0);
  return `PRJ-${year}-${String(max + 1).padStart(3, '0')}`;
}

const META = new Set(['updatedAt', 'updatedBy']);
const canon = (value) =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v,
  );

/** Différence entre deux versions : seuls les champs modifiés (métadonnées de mise à jour ignorées). */
export function diffProjects(previous, next) {
  const oldValue = {};
  const newValue = {};
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (META.has(key) || canon(previous[key]) === canon(next[key])) continue;
    if (previous[key] !== undefined) oldValue[key] = previous[key];
    if (next[key] !== undefined) newValue[key] = next[key];
  }
  return { oldValue, newValue };
}

/** Codes présents plusieurs fois (insensible à la casse, hors projets supprimés) : conflit entre postes à signaler. */
export function findDuplicateCodes(projects) {
  const seen = new Map();
  for (const p of projects.filter((x) => !x.deletedAt)) {
    const key = normalizeText(p.code);
    seen.set(key, [...(seen.get(key) ?? []), p.code]);
  }
  return [...seen.values()].filter((codes) => codes.length > 1).map((codes) => codes[0]);
}
