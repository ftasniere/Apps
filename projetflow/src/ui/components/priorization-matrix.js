import { h, uniqueId } from '../../core/dom.js';
import { svg } from '../../core/svg.js';
import { table } from './table.js';
import { rovingFocus } from './portfolio-chart.js';
import { CRITERIA } from '../../modules/portfolio/priorization-service.js';

const W = 520;
const H = 360;
const PAD = 48;
const pos = (score, size) => PAD + ((score - 1) / 4) * (size - PAD * 2);

/**
 * Matrice de priorisation : valeur stratégique (axe horizontal) × complexité (axe vertical, haut = faible complexité),
 * taille de la bulle = rang (plus grosse = mieux classée), contour selon le niveau de risque. Chaque bulle est focalisable
 * (flèches pour passer à la suivante dans l'ordre du classement, Entrée ouvre le projet) ; le classement complet est
 * donné en tableau.
 * @param {{ ranking: object[], onOpen?: (projectId: string) => void }} options
 */
export function priorizationMatrix({ ranking, onOpen = () => {} }) {
  const id = uniqueId('prio');
  const n = ranking.length;
  const description = ranking.length
    ? ranking.map((r) => `${r.rank}. ${r.name} : score ${r.total}`).join(' ; ')
    : 'Aucun projet à classer.';
  const spread = new Map(); // décale légèrement les bulles superposées (même case)
  const bubbles = ranking.map((r) => {
    const key = `${r.criteria.value}/${r.criteria.complexity}`;
    const k = spread.get(key) ?? 0;
    spread.set(key, k + 1);
    const cx = pos(r.criteria.value, W) + (k % 3) * 14 - 14;
    const cy = pos(6 - r.criteria.complexity, H) + Math.floor(k / 3) * 14;
    const radius = 8 + ((n - r.rank + 1) / Math.max(n, 1)) * 12;
    return svg(
      'g',
      {
        class: `matrix__bubble matrix__bubble--risk${r.criteria.risk}`,
        role: 'listitem',
        'data-project-id': r.projectId,
        'aria-label': `${r.rank}. ${r.name} : score ${r.total} sur 100, valeur ${r.criteria.value}, complexité ${r.criteria.complexity}, risque ${r.criteria.risk}`,
      },
      svg('circle', { cx, cy, r: radius, class: 'matrix__circle' }),
      svg('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', class: 'matrix__rank' }, String(r.rank)),
    );
  });
  rovingFocus(bubbles, { onActivate: (el) => onOpen(el.dataset.projectId) });
  const ticks = [1, 2, 3, 4, 5];
  const chart = svg(
    'svg',
    { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-labelledby': `${id}-t ${id}-d`, class: 'chart__svg matrix' },
    svg('title', { id: `${id}-t` }, 'Matrice de priorisation : valeur stratégique et complexité'),
    svg('desc', { id: `${id}-d` }, description),
    svg('rect', { x: PAD, y: PAD, width: W - PAD * 2, height: H - PAD * 2, class: 'matrix__frame', fill: 'none' }),
    svg('line', { x1: W / 2, y1: PAD, x2: W / 2, y2: H - PAD, class: 'matrix__axis' }),
    svg('line', { x1: PAD, y1: H / 2, x2: W - PAD, y2: H / 2, class: 'matrix__axis' }),
    ...ticks.map((t) => svg('text', { x: pos(t, W), y: H - PAD + 18, 'text-anchor': 'middle', class: 'chart__label' }, String(t))),
    ...ticks.map((t) => svg('text', { x: PAD - 10, y: pos(6 - t, H) + 4, 'text-anchor': 'end', class: 'chart__label' }, String(t))),
    svg('text', { x: W / 2, y: H - 6, 'text-anchor': 'middle', class: 'chart__label' }, 'Valeur stratégique →'),
    svg(
      'text',
      { x: 12, y: H / 2, 'text-anchor': 'middle', class: 'chart__label', transform: `rotate(-90 12 ${H / 2})` },
      'Complexité (haut = faible) →',
    ),
    svg('g', { role: 'list', 'aria-label': 'Projets classés' }, ...bubbles),
  );
  return h(
    'div',
    { class: 'stack', 'data-role': 'priorization-matrix' },
    h(
      'figure',
      { class: 'chart' },
      h('figcaption', { class: 'chart__title' }, 'Matrice de priorisation'),
      n ? chart : h('p', { class: 'empty' }, 'Aucun projet à classer.'),
    ),
    h(
      'p',
      { class: 'field__hint' },
      'Flèches : bulle suivante ou précédente ; Entrée : ouvrir le projet. Plus la bulle est grosse, mieux le projet est classé ; le contour s’épaissit avec le risque.',
    ),
    table({
      caption: 'Classement des projets',
      emptyText: 'Aucun projet à classer.',
      rows: ranking,
      columns: [
        { key: 'rank', label: 'Rang' },
        { key: 'name', label: 'Projet', render: (r) => h('a', { href: `#/projets/${r.projectId}` }, r.name) },
        { key: 'total', label: 'Score /100' },
        ...CRITERIA.map((c) => ({
          key: c.code,
          label: c.label,
          render: (r) => `${r.criteria[c.code]}${r.missing.includes(c.code) ? ' (non saisi)' : ''}`,
        })),
      ],
    }),
  );
}
