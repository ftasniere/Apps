import { h } from '../../core/dom.js';

export function card({ title, children = [], footer, headingLevel = 2 }) {
  return h(
    'section',
    { class: 'card' },
    title ? h(`h${headingLevel}`, { class: 'card__title' }, title) : null,
    h('div', { class: 'card__body' }, ...children),
    footer ? h('div', { class: 'card__footer' }, footer) : null,
  );
}
