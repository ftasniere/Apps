import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectsToCsv, projectsToJson, csvCell, CSV_COLUMNS } from '../../../src/modules/projects/project-export.js';
import { makeProject, money } from '../../helpers/project-fixtures.js';

const names = { res_A: 'Alex Exemple', res_S: 'Sam Exemple' };
const ctx = { resourceName: (id) => names[id] ?? '', exportedAt: '2026-03-02T09:00:00.000Z' };

test('CSV : BOM, séparateur « ; », en-têtes en français, fins de ligne CRLF', () => {
  const csv = projectsToCsv([makeProject(1, { name: 'Refonte', sponsorId: 'res_S' })], ctx);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const [header, row, end] = csv.slice(1).split('\r\n');
  assert.deepEqual(
    header.split(';'),
    CSV_COLUMNS.map((c) => c.label),
  );
  assert.equal(end, '');
  const cells = row.split(';');
  assert.equal(cells[0], 'PRJ-2026-001');
  assert.equal(cells[CSV_COLUMNS.findIndex((c) => c.key === 'manager')], 'Alex Exemple');
  assert.equal(cells[CSV_COLUMNS.findIndex((c) => c.key === 'sponsor')], 'Sam Exemple');
  assert.equal(cells[CSV_COLUMNS.findIndex((c) => c.key === 'status')], 'En cours');
});

test('CSV : dates ISO, montants décimaux à virgule, écart prévu − engagé', () => {
  const csv = projectsToCsv([makeProject(1, { budget: { planned: money(125_050), committed: money(200_000), spent: money(1) } })], ctx);
  const row = csv.slice(1).split('\r\n')[1].split(';');
  const at = (key) => row[CSV_COLUMNS.findIndex((c) => c.key === key)];
  assert.equal(at('plannedStart'), '2026-01-01');
  assert.equal(at('planned'), '1250,50');
  assert.equal(at('spent'), '0,01');
  assert.equal(at('variance'), '-749,50');
  assert.equal(at('currency'), 'EUR');
});

test('CSV : guillemets, points-virgules et retours à la ligne protégés', () => {
  assert.equal(csvCell('a;b'), '"a;b"');
  assert.equal(csvCell('dit "oui"'), '"dit ""oui"""');
  assert.equal(csvCell('ligne1\nligne2'), '"ligne1\nligne2"');
  assert.equal(csvCell(undefined), '');
});

test('CSV : neutralise l’injection de formules dans les textes, pas dans les nombres', () => {
  for (const evil of ['=SOMME(A1)', '+33123', '-2+3', '@cmd', '\t=1'])
    assert.ok(csvCell(evil).startsWith("'") || csvCell(evil).startsWith('"\''), evil);
  assert.equal(csvCell('-749,50', { numeric: true }), '-749,50');
  const csv = projectsToCsv([makeProject(1, { name: '=HYPERLINK("http://x")' })], ctx);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")"`));
});

test('JSON : enveloppe d’export (source, date, nombre) et projets complets', () => {
  const projects = [makeProject(1), makeProject(2)];
  const out = JSON.parse(projectsToJson(projects, ctx));
  assert.deepEqual([out.source, out.exportedAt, out.count], ['ProjetFlow', '2026-03-02T09:00:00.000Z', 2]);
  assert.deepEqual(out.projects, projects);
});

test('export vide : en-têtes seuls / tableau vide', () => {
  assert.equal(projectsToCsv([], ctx).slice(1).split('\r\n').length, 2);
  assert.deepEqual(JSON.parse(projectsToJson([], ctx)).projects, []);
});
