/**
 * Exports d'un rapport : CSV (Excel français : « ; », virgule décimale, UTF-8 avec BOM, CRLF, formules neutralisées),
 * JSON (rapport complet, valeurs brutes) et PDF (généré par l'application, sans dépendance). Fonctions PURES.
 */
import { AppError } from '../../core/errors.js';
import { csvCell } from '../projects/project-export.js';
import { formatMoney, toDecimal } from '../projects/project-model.js';
import { renderPdf } from './pdf-writer.js';

export const EXPORT_FORMATS = Object.freeze(
  [
    { code: 'csv', label: 'CSV (Excel)', mime: 'text/csv;charset=utf-8', ext: 'csv' },
    { code: 'json', label: 'JSON', mime: 'application/json;charset=utf-8', ext: 'json' },
    { code: 'pdf', label: 'PDF', mime: 'application/pdf', ext: 'pdf' },
  ].map((f) => Object.freeze(f)),
);

const BOM = String.fromCharCode(0xfeff);
const decimal = (n) => String(n).replace('.', ',');

/** Valeur brute d'une cellule pour le CSV (les montants sont des centimes entiers). */
function csvValue(column, row) {
  const v = row[column.key];
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return column.format === 'money' ? toDecimal(v) : decimal(v);
  return v;
}

export function reportToCsv(report, { table } = {}) {
  const t = table ? report.tables.find((x) => x.id === table) : report.tables[0];
  if (!t) throw new AppError('E_VALIDATION', 'Tableau de rapport inconnu.');
  const header = t.columns.map((c) => csvCell(c.label)).join(';');
  const rows = t.rows.map((r) => t.columns.map((c) => csvCell(csvValue(c, r), { numeric: typeof r[c.key] === 'number' })).join(';'));
  return `${BOM}${[header, ...rows].join('\r\n')}\r\n`;
}

export const reportToJson = (report) => `${JSON.stringify({ source: 'ProjetFlow', exportedAt: report.generatedAt, report }, null, 2)}\n`;

/** Texte affiché d'une cellule (écran et PDF) : montants localisés, nombres à la française. */
export function displayCell(column, row) {
  const v = row[column.key];
  if (v === null || v === undefined || v === '') return '';
  if (typeof v !== 'number') return String(v);
  if (column.format === 'money') return row.currency ? formatMoney({ amountMinor: v, currency: row.currency }) : toDecimal(v);
  return v.toLocaleString('fr-FR');
}

const describeFilters = (filters = {}) =>
  Object.entries(filters)
    .filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k} = ${Array.isArray(v) ? v.join(', ') : v}`)
    .join(' ; ');

export function reportToPdf(report) {
  const blocks = [
    { type: 'title', text: report.title },
    { type: 'text', text: `${report.scopeLabel || 'Tous les projets visibles'} — généré le ${report.generatedAt.slice(0, 10)}`, size: 10 },
    { type: 'text', text: `Filtres : ${describeFilters(report.filters) || 'aucun'}`, size: 9 },
    { type: 'kpis', items: report.kpis.map((k) => ({ label: k.label, value: String(k.value) })) },
    ...(report.charts ?? []).map((c) => ({ type: 'bars', title: c.title, series: c.series, max: c.max })),
    ...report.tables.map((t) => ({
      type: 'table',
      title: t.title,
      columns: t.columns,
      rows: t.rows.map((r) => t.columns.map((c) => displayCell(c, r))),
    })),
  ];
  return renderPdf({ blocks });
}

const slug = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
    .toLowerCase()
    .replace(new RegExp('[^a-z0-9]+', 'g'), '-')
    .replace(new RegExp('^-+|-+$', 'g'), '');

export function exportFilename(report, format) {
  const ext = EXPORT_FORMATS.find((f) => f.code === format)?.ext ?? format;
  return ['rapport', report.type, slug(report.scopeLabel), report.generatedAt.slice(0, 10)].filter(Boolean).join('-') + `.${ext}`;
}

/** Service d'export : droit `projects.export` (agrégats limités aux projets visibles), chaque export est journalisé. */
export function createExportService({ reports, auth, audit }) {
  return {
    formats: EXPORT_FORMATS,
    async exportReport(type, format, criteria = {}, { table } = {}) {
      auth.assertCan('projects.export');
      const spec = EXPORT_FORMATS.find((f) => f.code === format);
      if (!spec)
        throw new AppError('E_VALIDATION', 'Format d’export inconnu.', { details: { errors: { format: 'Format d’export inconnu.' } } });
      const report = await reports.build(type, criteria);
      const file = { filename: exportFilename(report, format), mime: spec.mime, count: report.tables[0]?.rows.length ?? 0 };
      if (format === 'csv') file.text = reportToCsv(report, { table });
      else if (format === 'json') file.text = reportToJson(report);
      else file.bytes = reportToPdf(report);
      await audit.record({
        action: 'report.export',
        actorId: auth.state().user?.id ?? null,
        objectType: 'report',
        objectId: type,
        newValue: { report: type, format, rows: file.count, filters: criteria, profile: auth.state().profile },
      });
      return file;
    },
  };
}
