import { h } from '../../core/dom.js';

/** Carte d'indicateur : libellé (dt), valeur (dd) et précision facultative. À placer dans un kpiGrid. */
export function kpiCard({ id, label, value, hint, tone = 'neutral' }) {
  return h(
    'div',
    { class: `kpi kpi--${tone}`, 'data-kpi': id },
    h('dt', { class: 'kpi__label' }, label),
    h('dd', { class: 'kpi__value' }, String(value)),
    hint ? h('dd', { class: 'kpi__hint' }, hint) : null,
  );
}

export const kpiGrid = (cards, label) => h('dl', { class: 'kpi-grid', 'aria-label': label }, ...cards);
