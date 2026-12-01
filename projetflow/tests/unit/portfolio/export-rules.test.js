import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportToCsv, reportToJson, reportToPdf, exportFilename, EXPORT_FORMATS } from '../../../src/modules/reports/export-service.js';

const report = () => ({
  type: 'budget',
  title: 'Rapport budgétaire',
  generatedAt: '2026-03-09T10:00:00.000Z',
  scopeLabel: 'Transformation',
  filters: { portfolioId: 'pfl_1', statuses: ['in_progress'] },
  kpis: [
    { id: 'total', label: 'Projets', value: 2 },
    { id: 'planned-EUR', label: 'Budget prévu (EUR)', value: '1 500,00 €' },
  ],
  tables: [
    {
      id: 'projects',
      title: 'Budget par projet',
      columns: [
        { key: 'code', label: 'Code' },
        { key: 'name', label: 'Projet' },
        { key: 'planned', label: 'Prévu', numeric: true, format: 'money' },
        { key: 'variance', label: 'Écart', numeric: true, format: 'money' },
      ],
      rows: [
        { code: 'A', name: 'Refonte "portail"', planned: 150000, variance: -500, currency: 'EUR' },
        { code: 'B', name: '=SOMME(A1:A2)', planned: 1200, variance: 0, currency: 'EUR' },
        { code: 'C', name: 'Ligne;avec;points-virgules', planned: 0, variance: 5, currency: 'EUR' },
      ],
    },
  ],
  charts: [
    {
      id: 'status',
      type: 'bars',
      title: 'Projets par statut',
      description: '2 projets en cours',
      series: [
        { label: 'En cours', value: 2 },
        { label: 'Clos', value: 0 },
      ],
    },
  ],
});

test('formats disponibles', () =>
  assert.deepEqual(
    EXPORT_FORMATS.map((f) => f.code),
    ['csv', 'json', 'pdf'],
  ));

test('CSV : BOM UTF-8, séparateur « ; », CRLF, en-têtes lisibles, décimale française, protection contre l’injection de formules', () => {
  const csv = reportToCsv(report());
  const lines = csv.split('\r\n');
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(lines[0].slice(1), 'Code;Projet;Prévu;Écart');
  assert.equal(lines[1], 'A;"Refonte ""portail""";1500,00;-5,00');
  assert.equal(lines[2], "B;'=SOMME(A1:A2);12,00;0,00");
  assert.equal(lines[3], 'C;"Ligne;avec;points-virgules";0,00;0,05');
  assert.equal(lines.at(-1), '', 'fin de fichier : CRLF');
});

test('CSV : tableau choisi par identifiant ; tableau inconnu refusé', () => {
  assert.ok(reportToCsv(report(), { table: 'projects' }).includes('Refonte'));
  assert.throws(
    () => reportToCsv(report(), { table: 'inconnu' }),
    (e) => e.code === 'E_VALIDATION',
  );
});

test('JSON : rapport complet (métadonnées, filtres, indicateurs, tableaux, graphiques), valeurs numériques brutes', () => {
  const parsed = JSON.parse(reportToJson(report()));
  assert.equal(parsed.source, 'ProjetFlow');
  assert.deepEqual(
    [parsed.report.type, parsed.report.filters.portfolioId, parsed.report.tables[0].rows[0].planned],
    ['budget', 'pfl_1', 150000],
  );
  assert.equal(parsed.report.charts[0].series.length, 2);
  assert.equal(parsed.exportedAt, '2026-03-09T10:00:00.000Z');
});

test('PDF : fichier valide (en-tête, table des références, fin), texte lisible, accents conservés', () => {
  const bytes = reportToPdf(report());
  assert.ok(bytes instanceof Uint8Array);
  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.startsWith('%PDF-1.'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.match(text, /Rapport budg\xe9taire/, 'é codé en WinAnsi');
  assert.match(text, /Transformation/);
  assert.match(text, /Refonte \\"portail\\"|Refonte "portail"/);
  assert.match(text, /Projets par statut/);
});

test('PDF : références croisées correctes (chaque objet est à l’offset annoncé)', () => {
  const text = new TextDecoder('latin1').decode(reportToPdf(report()));
  const xref = text.slice(text.lastIndexOf('\nxref\n') + 1);
  const count = Number(/xref\r?\n0 (\d+)/.exec(xref)[1]);
  const offsets = [...xref.matchAll(/(\d{10}) (\d{5}) ([nf])/g)].map((m) => [Number(m[1]), m[3]]);
  assert.equal(offsets.length, count);
  offsets.slice(1).forEach(([offset], i) => assert.match(text.slice(offset, offset + 12), new RegExp(`^${i + 1} 0 obj`)));
  const startxref = Number(/startxref\r?\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(startxref, startxref + 4), 'xref');
});

test('PDF : pagination des longs tableaux, en-tête répété, numéros de page', () => {
  const r = report();
  r.tables[0].rows = Array.from({ length: 120 }, (_, i) => ({
    code: `P${i}`,
    name: `Projet ${i}`,
    planned: i * 100,
    variance: 0,
    currency: 'EUR',
  }));
  const text = new TextDecoder('latin1').decode(reportToPdf(r));
  const pages = (text.match(/\/Type \/Page\b/g) ?? []).length;
  assert.ok(pages >= 3, `${pages} pages`);
  assert.equal(text.match(/\(Page \d+ \/ \d+\)/g).length, pages);
  assert.ok((text.match(/\(Prévu\)|\(Pr\\351vu\)|Pr\xe9vu/g) ?? []).length >= pages, 'en-tête de tableau répété');
});

test('PDF : caractères hors WinAnsi remplacés, parenthèses et barres échappées', () => {
  const r = report();
  r.title = 'Titre (test) \\ 日本 ✓';
  const text = new TextDecoder('latin1').decode(reportToPdf(r));
  assert.match(text, /Titre \\\(test\\\) \\\\ \?\? \?/);
});

test('nom de fichier : type, périmètre assaini, date', () => {
  assert.equal(exportFilename(report(), 'csv'), 'rapport-budget-transformation-2026-03-09.csv');
  assert.equal(
    exportFilename({ ...report(), scopeLabel: 'Direction « Finance » / 2026' }, 'pdf'),
    'rapport-budget-direction-finance-2026-2026-03-09.pdf',
  );
  assert.equal(exportFilename({ ...report(), scopeLabel: '' }, 'json'), 'rapport-budget-2026-03-09.json');
});
