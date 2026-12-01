/** Matrice dimensions × périodes de l'historique : tableau accessible (forme + libellé dans chaque cellule). */
import { h } from '../../core/dom.js';
import { statusIcon, statusLabel } from './weather-card.js';

/** @param {{ matrix: { periods: object[], rows: object[] }, onOpen?: (id: string) => void }} options */
export function weatherMatrix({ matrix, onOpen }) {
  if (!matrix.periods.length) return h('p', { class: 'empty' }, 'Aucune météo dans l’historique.');
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table weather-matrix', 'data-role': 'weather-matrix' },
      h('caption', {}, 'Statuts par dimension et par période'),
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', { scope: 'col' }, 'Dimension'),
          ...matrix.periods.map((p) =>
            h(
              'th',
              { scope: 'col' },
              onOpen ? h('button', { type: 'button', class: 'btn btn--link', onClick: () => onOpen(p.id) }, p.label) : p.label,
              p.state === 'draft' ? h('span', { class: 'muted' }, ' (brouillon)') : null,
            ),
          ),
        ),
      ),
      h(
        'tbody',
        {},
        ...matrix.rows.map((row) =>
          h(
            'tr',
            {},
            h('th', { scope: 'row' }, row.label),
            ...row.cells.map((cell) =>
              h(
                'td',
                { 'data-status': cell ?? '' },
                cell ? h('span', { class: 'weather-chip' }, statusIcon(cell, 16), h('span', {}, statusLabel(cell))) : '—',
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
