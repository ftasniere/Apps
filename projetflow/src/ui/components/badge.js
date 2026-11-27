import { h } from '../../core/dom.js';

/** @param {{ label: string, tone?: 'neutral'|'info'|'success'|'warning'|'danger' }} options */
export function badge({ label, tone = 'neutral' }) {
  return h('span', { class: `badge badge--${tone}` }, label);
}
