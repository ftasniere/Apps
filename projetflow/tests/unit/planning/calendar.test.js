import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalendar, toDay, toIso } from '../../../src/modules/planning/calendar.js';
import { D, ISO, cal } from '../../helpers/planning-fixtures.js';

test('conversion ISO ↔ jour d’époque : aller-retour exact, dates invalides refusées', () => {
  assert.equal(toIso(toDay('2026-03-02')), '2026-03-02');
  assert.equal(toIso(toDay('2024-02-29')), '2024-02-29');
  assert.equal(toDay('1970-01-02') - toDay('1970-01-01'), 1);
  for (const bad of ['2026-02-30', '02/03/2026', '', undefined]) assert.throws(() => toDay(bad), /Date invalide/);
});

test('jours ouvrés : lundi–vendredi', () => {
  const c = cal();
  assert.equal(c.isWorking(D('2026-03-02')), true); // lundi
  assert.equal(c.isWorking(D('2026-03-06')), true); // vendredi
  assert.equal(c.isWorking(D('2026-03-07')), false); // samedi
  assert.equal(c.isWorking(D('2026-03-08')), false); // dimanche
});

test('jours fériés exclus du calendrier', () => {
  const c = cal(['2026-03-04']);
  assert.equal(c.isWorking(D('2026-03-04')), false);
  assert.equal(c.nextWorking(D('2026-03-04')), D('2026-03-05'));
});

test('nextWorking / prevWorking', () => {
  const c = cal();
  assert.equal(ISO(c.nextWorking(D('2026-03-07'))), '2026-03-09');
  assert.equal(ISO(c.nextWorking(D('2026-03-09'))), '2026-03-09');
  assert.equal(ISO(c.prevWorking(D('2026-03-08'))), '2026-03-06');
  assert.equal(ISO(c.prevWorking(D('2026-03-06'))), '2026-03-06');
});

test('shift : décalage en jours ouvrés, positif et négatif', () => {
  const c = cal();
  const s = (iso, n) => ISO(c.shift(D(iso), n));
  assert.equal(s('2026-03-06', 1), '2026-03-09');
  assert.equal(s('2026-03-02', 4), '2026-03-06');
  assert.equal(s('2026-03-02', 5), '2026-03-09');
  assert.equal(s('2026-03-09', -1), '2026-03-06');
  assert.equal(s('2026-03-02', 0), '2026-03-02');
  assert.equal(s('2026-03-02', 260), '2027-03-01', 'un an ouvré = 260 jours');
});

test('endFromStart / startFromEnd : durée inclusive en jours ouvrés', () => {
  const c = cal();
  assert.equal(ISO(c.endFromStart(D('2026-03-02'), 5)), '2026-03-06');
  assert.equal(ISO(c.endFromStart(D('2026-03-04'), 5)), '2026-03-10');
  assert.equal(ISO(c.endFromStart(D('2026-03-02'), 1)), '2026-03-02');
  assert.equal(ISO(c.startFromEnd(D('2026-03-10'), 5)), '2026-03-04');
  assert.equal(ISO(cal(['2026-03-04']).endFromStart(D('2026-03-02'), 3)), '2026-03-05');
});

test('diff et countWorking', () => {
  const c = cal();
  assert.equal(c.diff(D('2026-03-02'), D('2026-03-09')), 5);
  assert.equal(c.diff(D('2026-03-09'), D('2026-03-02')), -5);
  assert.equal(c.diff(D('2026-03-02'), D('2026-03-02')), 0);
  assert.equal(c.countWorking(D('2026-03-02'), D('2026-03-08')), 5);
  assert.equal(c.countWorking(D('2026-03-08'), D('2026-03-02')), 0);
  assert.equal(cal(['2026-03-04']).countWorking(D('2026-03-02'), D('2026-03-06')), 4);
});

test('diff cohérent avec shift sur de longues durées et des jours fériés', () => {
  const c = cal(['2026-04-06', '2026-05-01', '2026-12-25']);
  const start = D('2026-03-02');
  for (const n of [1, 7, 33, 120, 300]) assert.equal(c.diff(start, c.shift(start, n)), n);
});

test('calendrier sans jour ouvré refusé', () => {
  assert.throws(() => createCalendar({ weekdays: [] }), /au moins un jour ouvré/);
});
