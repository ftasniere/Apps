import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterItems, mergeItems, normalizeItem, severityLabel, sortItems, summarize } from '../../../src/core/notification-center.js';

const item = (id, extra = {}) =>
  normalizeItem({ id, category: 'risk_critical', severity: 'warning', title: `T${id}`, message: 'm', date: '2026-03-01', ...extra });

test('normalisation : sévérité inconnue ramenée à « information », textes bornés, lu par défaut faux', () => {
  const n = normalizeItem({ id: 7, category: 'x', severity: 'catastrophe', title: 'a'.repeat(500), message: 'b'.repeat(900) });
  assert.equal(n.severity, 'info');
  assert.equal(n.title.length, 200);
  assert.equal(n.message.length, 500);
  assert.equal(n.read, false);
  assert.equal(n.id, '7');
  assert.equal(severityLabel('critical'), 'Critique');
});

test('fusion sans doublon (le premier gagne) ; tri : sévérité, non lus, date, titre', () => {
  const merged = mergeItems([[item('a')], [item('a', { title: 'autre' }), item('b')]]);
  assert.deepEqual(
    merged.map((i) => [i.id, i.title]),
    [
      ['a', 'Ta'],
      ['b', 'Tb'],
    ],
  );
  const sorted = sortItems([
    item('1', { severity: 'info', date: '2026-04-01' }),
    item('2', { severity: 'critical', read: true }),
    item('3', { severity: 'critical', read: false }),
    item('4', { severity: 'warning', date: '2026-05-01' }),
    item('5', { severity: 'warning', date: '2026-02-01' }),
  ]);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['3', '2', '4', '5', '1'],
  );
});

test('filtres : catégories, sévérités, projet, source, non lus, texte ; décomptes', () => {
  const items = [
    item('1', { category: 'a', projectId: 'p1', severity: 'critical' }),
    item('2', { category: 'b', projectId: 'p2', read: true, source: 'event' }),
    item('3', { category: 'a', projectId: 'p1', title: 'Fournisseur' }),
  ];
  assert.deepEqual(
    filterItems(items, { categories: ['a'] }).map((i) => i.id),
    ['1', '3'],
  );
  assert.deepEqual(
    filterItems(items, { projectId: 'p2' }).map((i) => i.id),
    ['2'],
  );
  assert.deepEqual(
    filterItems(items, { unreadOnly: true }).map((i) => i.id),
    ['1', '3'],
  );
  assert.deepEqual(
    filterItems(items, { source: 'event' }).map((i) => i.id),
    ['2'],
  );
  assert.deepEqual(
    filterItems(items, { text: 'fourn' }).map((i) => i.id),
    ['3'],
  );
  assert.deepEqual(
    filterItems(items, { severities: ['critical'] }).map((i) => i.id),
    ['1'],
  );
  assert.deepEqual(summarize(items), { total: 3, unread: 2, critical: 1, byCategory: { a: 2 } });
});
