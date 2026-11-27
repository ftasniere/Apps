import { h } from '../../core/dom.js';
import { button } from './button.js';

const LABELS = { info: 'Information', success: 'Succès', warning: 'Attention', error: 'Erreur' };

/**
 * Le niveau est aussi exprimé par un libellé texte (jamais par la couleur seule).
 * @param {{ level?: keyof typeof LABELS, message: string, title?: string, onDismiss?: () => void }} options
 */
export function alert({ level = 'info', message, title, onDismiss }) {
  return h(
    'div',
    { class: `alert alert--${level}`, role: level === 'error' || level === 'warning' ? 'alert' : 'status' },
    h(
      'div',
      { class: 'alert__content' },
      h('strong', { class: 'alert__title' }, title ?? LABELS[level]),
      h('p', { class: 'alert__message' }, message),
    ),
    onDismiss ? button({ label: 'Fermer', variant: 'ghost', onClick: onDismiss, attrs: { 'aria-label': 'Fermer la notification' } }) : null,
  );
}
