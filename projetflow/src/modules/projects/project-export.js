/**
 * Exports JSON et CSV (téléchargement local : aucune écriture sur OneDrive).
 * CSV pour Excel en français : séparateur « ; », virgule décimale, UTF-8 avec BOM, fins de ligne CRLF.
 * Les textes commençant par = + - @ (ou tabulation) sont neutralisés contre l'injection de formules.
 */
import { HEALTH, PHASES, PRIORITIES, STATUSES, VISIBILITIES, labelOf, toDecimal } from './project-model.js';

const decimal = (money) => (money && Number.isInteger(money.amountMinor) ? toDecimal(money.amountMinor) : '');
const variance = (p) =>
  p.budget?.planned && p.budget?.committed ? toDecimal(p.budget.planned.amountMinor - p.budget.committed.amountMinor) : '';

// Marque d'ordre des octets : Excel reconnaît ainsi l'UTF-8 (accents).
const BOM = String.fromCharCode(0xfeff);

export const CSV_COLUMNS = Object.freeze([
  { key: 'code', label: 'Code', get: (p) => p.code },
  { key: 'name', label: 'Nom', get: (p) => p.name },
  { key: 'status', label: 'Statut', get: (p) => labelOf(STATUSES, p.status) },
  { key: 'phase', label: 'Phase', get: (p) => (p.phase ? labelOf(PHASES, p.phase) : '') },
  { key: 'priority', label: 'Priorité', get: (p) => labelOf(PRIORITIES, p.priority) },
  { key: 'health', label: 'Santé', get: (p) => (p.health ? labelOf(HEALTH, p.health) : '') },
  { key: 'manager', label: 'Chef de projet', get: (p, ctx) => ctx.resourceName?.(p.managerId) ?? '' },
  { key: 'sponsor', label: 'Sponsor', get: (p, ctx) => (p.sponsorId ? (ctx.resourceName?.(p.sponsorId) ?? '') : '') },
  { key: 'plannedStart', label: 'Début prévu', get: (p) => p.plannedStart },
  { key: 'plannedEnd', label: 'Fin prévue', get: (p) => p.plannedEnd },
  { key: 'actualStart', label: 'Début réel', get: (p) => p.actualStart },
  { key: 'actualEnd', label: 'Fin réelle', get: (p) => p.actualEnd },
  { key: 'progress', label: 'Avancement (%)', get: (p) => p.progress, numeric: true },
  {
    key: 'currency',
    label: 'Devise',
    get: (p) => p.budget?.planned?.currency ?? p.budget?.committed?.currency ?? p.budget?.spent?.currency,
  },
  { key: 'planned', label: 'Budget prévu', get: (p) => decimal(p.budget?.planned), numeric: true },
  { key: 'committed', label: 'Budget engagé', get: (p) => decimal(p.budget?.committed), numeric: true },
  { key: 'spent', label: 'Budget consommé', get: (p) => decimal(p.budget?.spent), numeric: true },
  { key: 'variance', label: 'Écart budget', get: variance, numeric: true },
  { key: 'visibility', label: 'Visibilité', get: (p) => (p.visibility ? labelOf(VISIBILITIES, p.visibility) : '') },
  { key: 'createdAt', label: 'Créé le', get: (p) => p.createdAt },
  { key: 'updatedAt', label: 'Modifié le', get: (p) => p.updatedAt },
]);

/** Cellule CSV : protégée contre l'injection de formules (sauf nombres) et correctement échappée. */
export function csvCell(value, { numeric = false } = {}) {
  let text = value === undefined || value === null ? '' : String(value);
  if (!numeric && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Colonnes des champs personnalisés marqués « exportables » (les champs inactifs et non exportables sont exclus). */
const customColumns = (defs = []) =>
  defs
    .filter((d) => d.exportable !== false && d.active !== false)
    .map((d) => ({
      key: `custom.${d.key}`,
      label: d.label,
      numeric: d.type === 'number' || d.type === 'formula',
      get: (p) => (typeof p.custom?.[d.key] === 'boolean' ? (p.custom[d.key] ? 'Oui' : 'Non') : p.custom?.[d.key]),
    }));

export function projectsToCsv(projects, ctx = {}) {
  const columns = [...CSV_COLUMNS, ...customColumns(ctx.customFields)];
  const header = columns.map((c) => csvCell(c.label)).join(';');
  const rows = projects.map((p) => columns.map((c) => csvCell(c.get(p, ctx), { numeric: c.numeric })).join(';'));
  return `${BOM}${[header, ...rows].join('\r\n')}\r\n`;
}

export function projectsToJson(projects, { exportedAt = new Date().toISOString(), customFields } = {}) {
  const hidden = new Set((customFields ?? []).filter((d) => d.exportable === false).map((d) => d.key));
  if (hidden.size)
    projects = projects.map((p) =>
      p.custom ? { ...p, custom: Object.fromEntries(Object.entries(p.custom).filter(([k]) => !hidden.has(k))) } : p,
    );
  return `${JSON.stringify({ source: 'ProjetFlow', exportedAt, count: projects.length, projects }, null, 2)}\n`;
}
