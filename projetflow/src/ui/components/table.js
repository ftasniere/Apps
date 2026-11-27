import { h } from '../../core/dom.js';

/**
 * @param {{ caption?: string, columns: { key: string, label: string, render?: (row: object) => Node|string }[],
 *   rows: object[], emptyText?: string }} options
 */
export function table({ caption, columns, rows, emptyText = 'Aucune donnée à afficher.' }) {
  const body = rows.length
    ? rows.map((row) => h('tr', {}, ...columns.map((c) => h('td', {}, c.render ? c.render(row) : (row[c.key] ?? '')))))
    : [h('tr', {}, h('td', { class: 'table__empty', colspan: columns.length }, emptyText))];

  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table' },
      caption ? h('caption', {}, caption) : null,
      h('thead', {}, h('tr', {}, ...columns.map((c) => h('th', { scope: 'col' }, c.label)))),
      h('tbody', {}, ...body),
    ),
  );
}
