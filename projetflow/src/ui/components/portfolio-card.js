import { h } from '../../core/dom.js';
import { badge } from './badge.js';

/** Carte d'un portefeuille : nom, responsable, année, nombre de projets (visibles) ; lien vers la fiche. */
export function portfolioCard({ portfolio, ownerName }) {
  const archived = portfolio.status === 'archived';
  return h(
    'article',
    { class: 'card portfolio-card', 'data-portfolio': portfolio.id, 'aria-label': portfolio.name },
    h(
      'div',
      { class: 'card__body stack' },
      h('h3', { class: 'card__title' }, h('a', { href: `#/portefeuille/${portfolio.id}` }, portfolio.name)),
      h(
        'p',
        { class: 'toolbar' },
        badge({ label: `${portfolio.projectCount} projet(s)`, tone: 'info' }),
        portfolio.year ? badge({ label: String(portfolio.year) }) : null,
        archived ? badge({ label: 'Archivé' }) : null,
      ),
      portfolio.description ? h('p', {}, portfolio.description) : null,
      h('p', { class: 'field__hint' }, ownerName ? `Responsable : ${ownerName}` : 'Sans responsable'),
    ),
  );
}
