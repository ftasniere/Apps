/**
 * Évolution du statut global dans le temps : courbe en escalier (SVG inline), un point par période avec la forme du statut,
 * navigation aux flèches, et tableau équivalent sous le graphique.
 */
import { h, uniqueId } from '../../core/dom.js';
import { svg } from '../../core/svg.js';
import { STATUSES, labelOf } from '../../modules/weather/weather-model.js';
import { table } from './table.js';

const W = 560;
const H = 180;
const PAD = { left: 70, right: 20, top: 16, bottom: 36 };
const COLOR = { green: '#1E8E3E', amber: '#F59E0B', red: '#D93025' };

function marker(status, x, y) {
  if (status === 'amber')
    return svg('polygon', {
      points: `${x},${y - 8} ${x + 8},${y + 7} ${x - 8},${y + 7}`,
      fill: COLOR.amber,
      stroke: '#1B2330',
      'stroke-width': 1.5,
    });
  if (status === 'red')
    return svg('rect', { x: x - 7, y: y - 7, width: 14, height: 14, fill: COLOR.red, stroke: '#1B2330', 'stroke-width': 1.5 });
  return svg('circle', { cx: x, cy: y, r: 7.5, fill: COLOR.green, stroke: '#1B2330', 'stroke-width': 1.5 });
}

/** @param {{ series: { id: string, period: { label?: string, end: string }, status: string, trend: string }[], onOpen?: (id: string) => void }} options */
export function weatherTrendChart({ series, onOpen }) {
  const id = uniqueId('wtc');
  const title = 'Évolution de la météo globale';
  const description = series.length
    ? `${series.length} période(s) : ${series.map((p) => `${p.period.label || p.period.end} ${labelOf(STATUSES, p.status).toLowerCase()}`).join(', ')}.`
    : 'Aucune météo validée.';
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const xOf = (i) => PAD.left + (series.length === 1 ? plotW / 2 : (i / (series.length - 1)) * plotW);
  const yOf = (score) => PAD.top + plotH - (score / 2) * plotH;
  const points = series.map((p, i) => ({ ...p, x: xOf(i), y: yOf(STATUSES.find((s) => s.code === p.status)?.score ?? 0) }));
  const path = points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `H ${p.x} V ${p.y}`)).join(' ');
  const nodes = points.map((p) => {
    const label = `${p.period.label || p.period.end} : ${labelOf(STATUSES, p.status)}`;
    const node = svg(
      'g',
      { tabindex: 0, role: 'button', 'aria-label': label, class: 'weather-point', 'data-weather': p.id },
      marker(p.status, p.x, p.y),
      svg('title', {}, label),
    );
    node.addEventListener('click', () => onOpen?.(p.id));
    return node;
  });
  nodes.forEach((node, i) =>
    node.addEventListener('keydown', (e) => {
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: nodes.length - 1 }[e.key];
      if (next !== undefined) {
        e.preventDefault();
        nodes[(next + nodes.length) % nodes.length].focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onOpen?.(points[i].id);
      }
    }),
  );
  const chart = svg(
    'svg',
    { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-labelledby': `${id}-t ${id}-d`, class: 'weather-chart', width: '100%' },
    svg('title', { id: `${id}-t` }, title),
    svg('desc', { id: `${id}-d` }, description),
    ...STATUSES.map((s) =>
      svg(
        'g',
        {},
        svg('line', { x1: PAD.left, x2: W - PAD.right, y1: yOf(s.score), y2: yOf(s.score), stroke: 'currentColor', 'stroke-opacity': 0.2 }),
        svg('text', { x: PAD.left - 8, y: yOf(s.score) + 4, 'text-anchor': 'end', 'font-size': 12, fill: 'currentColor' }, s.label),
      ),
    ),
    svg('path', { d: path, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-opacity': 0.6 }),
    ...nodes,
    ...points.map((p) =>
      svg(
        'text',
        { x: p.x, y: H - 12, 'text-anchor': 'middle', 'font-size': 11, fill: 'currentColor', 'aria-hidden': 'true' },
        String(p.period.label || p.period.end).slice(0, 12),
      ),
    ),
  );
  return h(
    'figure',
    { class: 'chart weather-trend', 'data-chart': title },
    h('figcaption', { class: 'chart__title' }, title),
    series.length ? chart : h('p', { class: 'empty' }, 'Aucune météo validée : le graphique apparaîtra après la première validation.'),
    h('p', { class: 'chart__description' }, description),
    h(
      'details',
      { class: 'chart__data' },
      h('summary', {}, 'Données du graphique'),
      table({
        caption: `${title} : données`,
        emptyText: 'Aucune donnée.',
        columns: [
          { key: 'period', label: 'Période', render: (p) => p.period.label || p.period.end },
          { key: 'status', label: 'Statut', render: (p) => labelOf(STATUSES, p.status) },
          { key: 'progress', label: 'Avancement', render: (p) => (p.indicators.progress === null ? '—' : `${p.indicators.progress} %`) },
          { key: 'spent', label: 'Budget consommé', render: (p) => (p.indicators.spent === null ? '—' : `${p.indicators.spent} %`) },
        ],
        rows: series,
      }),
    ),
  );
}
