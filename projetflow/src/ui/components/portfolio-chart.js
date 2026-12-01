import { h, uniqueId } from '../../core/dom.js';
import { svg } from '../../core/svg.js';
import { table } from './table.js';

const clip = (text, max) => (String(text).length > max ? `${String(text).slice(0, max - 1)}…` : String(text));

/** Alternative textuelle d'un graphique : les mêmes données sous forme de tableau (repliable). */
const dataTable = (caption, rows, columns) =>
  h('details', { class: 'chart__data' }, h('summary', {}, 'Données du graphique'), table({ caption, columns, rows }));

/** Navigation clavier entre les éléments d'un graphique (flèches, Début, Fin) : un seul arrêt de tabulation (tabindex itinérant). */
function rovingFocus(items, { onActivate } = {}) {
  items.forEach((el, i) => {
    el.tabIndex = i === 0 ? 0 : -1;
    el.addEventListener('keydown', (e) => {
      const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
      if (next !== undefined) {
        e.preventDefault();
        const target = items[(next + items.length) % items.length];
        items.forEach((x) => (x.tabIndex = -1));
        target.tabIndex = 0;
        target.focus();
      } else if ((e.key === 'Enter' || e.key === ' ') && onActivate) {
        e.preventDefault();
        onActivate(el);
      }
    });
  });
}

const ROW = 28;
const LABEL_W = 170;
const BAR_W = 360;

/**
 * Graphique en barres horizontales (SVG). Chaque barre porte sa valeur en texte (jamais la couleur seule) et un nom
 * accessible ; flèches pour passer d'une barre à l'autre ; tableau équivalent sous le graphique.
 * @param {{ title: string, description: string, series: { label: string, value: number }[], max?: number, unit?: string }} options
 */
export function barChart({ title, description, series, max, unit = '' }) {
  const id = uniqueId('chart');
  const top = max ?? Math.max(1, ...series.map((s) => s.value));
  const height = Math.max(ROW, series.length * ROW) + 8;
  const bars = series.map((s, i) => {
    const w = Math.max(0, Math.min(1, s.value / top)) * BAR_W;
    return svg(
      'g',
      { class: 'chart__bar', role: 'listitem', 'aria-label': `${s.label} : ${s.value}${unit}`, 'data-label': s.label },
      svg('text', { x: LABEL_W - 8, y: i * ROW + 18, 'text-anchor': 'end', class: 'chart__label' }, clip(s.label, 26)),
      svg('rect', { x: LABEL_W, y: i * ROW + 4, width: Math.max(w, 1), height: ROW - 10, rx: 3, class: 'chart__rect' }),
      svg('text', { x: LABEL_W + w + 6, y: i * ROW + 18, class: 'chart__value' }, `${s.value}${unit}`),
    );
  });
  rovingFocus(bars);
  const chart = svg(
    'svg',
    {
      viewBox: `0 0 ${LABEL_W + BAR_W + 70} ${height}`,
      role: 'img',
      'aria-labelledby': `${id}-t ${id}-d`,
      class: 'chart__svg',
      preserveAspectRatio: 'xMinYMin meet',
    },
    svg('title', { id: `${id}-t` }, title),
    svg('desc', { id: `${id}-d` }, description),
    svg('g', { role: 'list', 'aria-label': title }, ...bars),
  );
  return h(
    'figure',
    { class: 'chart', 'data-chart': title },
    h('figcaption', { class: 'chart__title' }, title),
    series.length ? chart : h('p', { class: 'empty' }, 'Aucune donnée à représenter.'),
    h('p', { class: 'chart__description' }, description),
    dataTable(
      `${title} : données`,
      series.map((s) => ({ label: s.label, value: `${s.value}${unit}` })),
      [
        { key: 'label', label: 'Élément' },
        { key: 'value', label: 'Valeur' },
      ],
    ),
  );
}

const MEASURES = [
  ['planned', 'Prévu', 'chart__rect--a'],
  ['committed', 'Engagé', 'chart__rect--b'],
  ['spent', 'Consommé', 'chart__rect--c'],
];

/** Budget consolidé : trois barres (prévu, engagé, consommé) par devise ; valeurs en texte ; jamais de mélange de devises. */
export function budgetChart({ budget, format }) {
  const currencies = Object.keys(budget);
  const series = currencies.flatMap((c) =>
    MEASURES.map(([key, label]) => ({ label: `${label} (${c})`, value: budget[c][key], key, currency: c })),
  );
  const top = Math.max(1, ...series.map((s) => Math.abs(s.value)));
  const id = uniqueId('chart');
  const description = currencies.length
    ? currencies
        .map(
          (c) =>
            `${c} : prévu ${format(budget[c].planned, c)}, engagé ${format(budget[c].committed, c)}, consommé ${format(budget[c].spent, c)}, restant ${format(budget[c].remaining, c)}`,
        )
        .join(' ; ')
    : 'Aucun budget renseigné.';
  const bars = series.map((s, i) => {
    const w = (Math.abs(s.value) / top) * BAR_W;
    const cls = MEASURES.find(([k]) => k === s.key)[2];
    return svg(
      'g',
      { class: 'chart__bar', role: 'listitem', 'aria-label': `${s.label} : ${format(s.value, s.currency)}` },
      svg('text', { x: LABEL_W - 8, y: i * ROW + 18, 'text-anchor': 'end', class: 'chart__label' }, s.label),
      svg('rect', { x: LABEL_W, y: i * ROW + 4, width: Math.max(w, 1), height: ROW - 10, rx: 3, class: `chart__rect ${cls}` }),
      svg('text', { x: LABEL_W + w + 6, y: i * ROW + 18, class: 'chart__value' }, format(s.value, s.currency)),
    );
  });
  rovingFocus(bars);
  const chart = svg(
    'svg',
    {
      viewBox: `0 0 ${LABEL_W + BAR_W + 130} ${Math.max(ROW, series.length * ROW) + 8}`,
      role: 'img',
      'aria-labelledby': `${id}-t ${id}-d`,
      class: 'chart__svg',
    },
    svg('title', { id: `${id}-t` }, 'Budget consolidé'),
    svg('desc', { id: `${id}-d` }, description),
    svg('g', { role: 'list', 'aria-label': 'Budget consolidé' }, ...bars),
  );
  return h(
    'figure',
    { class: 'chart', 'data-chart': 'Budget consolidé' },
    h('figcaption', { class: 'chart__title' }, 'Budget consolidé'),
    series.length ? chart : h('p', { class: 'empty' }, 'Aucun budget renseigné.'),
    h('p', { class: 'chart__description' }, description),
    dataTable(
      'Budget consolidé : données',
      series.map((s) => ({ label: s.label, value: format(s.value, s.currency) })),
      [
        { key: 'label', label: 'Mesure' },
        { key: 'value', label: 'Montant' },
      ],
    ),
  );
}

export { rovingFocus };
