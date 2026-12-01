/**
 * Matrice influence × intérêt en SVG inline : grille 5×5, quadrants nommés, chaque partie prenante est un élément focalisable
 * (flèches ← → ↑ ↓ pour passer d'une partie prenante à l'autre) ; un tableau équivalent est fourni sous le graphique.
 */
import { h } from '../../core/dom.js';
import { QUADRANTS, SUPPORT_LEVELS, labelOf } from '../../modules/communication/communication-model.js';
import { table } from './table.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (name, attrs = {}, ...children) => {
  const el = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const c of children) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
};
const CELL = 64;
const PAD = 44;

export function stakeholderMatrix({ matrix, onOpen }) {
  const size = PAD + CELL * 5;
  const desc = QUADRANTS.map((q) => `${q.label} : ${matrix.quadrants[q.code].map((s) => s.name).join(', ') || 'aucune'}`).join(' ; ');
  const graphic = svg(
    'svg',
    {
      viewBox: `0 0 ${size} ${size}`,
      role: 'group',
      'aria-labelledby': 'matrix-title matrix-desc',
      class: 'stakeholder-matrix',
      width: '100%',
    },
    svg('title', { id: 'matrix-title' }, 'Matrice influence × intérêt des parties prenantes'),
    svg('desc', { id: 'matrix-desc' }, `${matrix.total} partie(s) prenante(s). Seuil : ${matrix.threshold}. ${desc}`),
  );
  const focusable = [];
  for (const cell of matrix.cells) {
    const col = cell.interest - 1;
    const row = 5 - cell.influence;
    const x = PAD + col * CELL;
    const y = row * CELL;
    const hot = cell.quadrant === 'manage_closely';
    graphic.append(
      svg('rect', {
        x,
        y,
        width: CELL,
        height: CELL,
        class: `matrix-cell matrix-cell--${cell.quadrant}${hot ? ' is-hot' : ''}`,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-opacity': '0.35',
      }),
    );
    cell.items.forEach((s, i) => {
      const cx = x + 14 + (i % 3) * 18;
      const cy = y + 16 + Math.floor(i / 3) * 18;
      const label = `${s.name}, influence ${s.influence}, intérêt ${s.interest}, soutien ${labelOf(SUPPORT_LEVELS, s.supportLevel)}`;
      const node = svg(
        'g',
        { tabindex: 0, role: 'button', 'aria-label': label, 'data-stakeholder': s.id, class: 'matrix-point' },
        svg('circle', { cx, cy, r: 7, fill: 'currentColor' }),
        svg('title', {}, label),
      );
      node.append(
        svg(
          'text',
          { x: cx, y: cy + 3, 'text-anchor': 'middle', 'font-size': 8, fill: 'var(--color-bg, #fff)', 'aria-hidden': 'true' },
          s.name.slice(0, 1).toUpperCase(),
        ),
      );
      node.addEventListener('click', () => onOpen?.(s));
      node.addEventListener('keydown', (e) => {
        const at = focusable.indexOf(node);
        const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen?.(s);
        } else if (move) {
          e.preventDefault();
          focusable[(at + move + focusable.length) % focusable.length]?.focus();
        }
      });
      focusable.push(node);
      graphic.append(node);
    });
  }
  for (let level = 1; level <= 5; level += 1) {
    graphic.append(
      svg(
        'text',
        { x: PAD - 10, y: (5 - level) * CELL + CELL / 2 + 4, 'text-anchor': 'end', 'font-size': 12, fill: 'currentColor' },
        level,
      ),
    );
    graphic.append(
      svg(
        'text',
        { x: PAD + (level - 1) * CELL + CELL / 2, y: size - 8, 'text-anchor': 'middle', 'font-size': 12, fill: 'currentColor' },
        level,
      ),
    );
  }
  graphic.append(
    svg('text', { x: 10, y: 14, 'font-size': 11, fill: 'currentColor' }, 'Influence ↑'),
    svg('text', { x: size - 6, y: size - 24, 'text-anchor': 'end', 'font-size': 11, fill: 'currentColor' }, 'Intérêt →'),
  );
  return h(
    'div',
    { class: 'stack' },
    h('div', { class: 'matrix-wrap' }, graphic),
    table({
      caption: 'Parties prenantes par quadrant (équivalent textuel de la matrice)',
      emptyText: 'Aucune partie prenante.',
      columns: [
        { key: 'quadrant', label: 'Quadrant', render: (r) => r.label },
        { key: 'names', label: 'Parties prenantes', render: (r) => r.names || '—' },
      ],
      rows: QUADRANTS.map((q) => ({
        label: `${q.label} (${q.hint})`,
        names: matrix.quadrants[q.code].map((s) => `${s.name} (${s.influence}/${s.interest})`).join(', '),
      })),
    }),
  );
}
