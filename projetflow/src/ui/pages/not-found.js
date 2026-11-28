import { h } from '../../core/dom.js';

export function notFoundView() {
  return h(
    'div',
    { class: 'stack' },
    h('h1', {}, 'Page introuvable'),
    h('p', {}, 'La page demandée n’existe pas.'),
    h('a', { href: '#/', class: 'btn btn--primary' }, 'Retour à l’accueil'),
  );
}
