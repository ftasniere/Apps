import { h } from '../../core/dom.js';
import { labelOf } from '../../modules/documents/document-model.js';
import { icon } from '../icons/icons.js';
import { button } from './button.js';
import { badge } from './badge.js';
import { confidentialityBadge, statusBadge } from './document-ui.js';
import { formatDate } from '../pages/page-helpers.js';

/**
 * Carte document (vue grille) : icône SVG, titre, type, version, statut, projet, phase, mise à jour, responsable, actions rapides.
 * @param {{ doc: object, settings: { types: object[] }, projects: object, people: object, favorite?: boolean,
 *   selected?: boolean, onToggleFavorite?: () => void, onSelect?: (on: boolean) => void }} options
 */
export function documentCard({
  doc,
  settings,
  projects = {},
  people = {},
  favorite = false,
  selected = false,
  onToggleFavorite,
  onSelect,
}) {
  const title = h('a', { href: `#/documents/${doc.id}`, class: 'document-card__title' }, doc.title);
  const select = onSelect
    ? h(
        'label',
        { class: 'checkbox document-card__select' },
        h('input', {
          type: 'checkbox',
          checked: selected,
          onChange: (e) => onSelect(e.target.checked),
          'aria-label': `Sélectionner « ${doc.title} »`,
        }),
      )
    : null;
  return h(
    'article',
    { class: 'card document-card', 'data-doc': doc.id, 'aria-label': `Document ${doc.title}` },
    h(
      'div',
      { class: 'card__body stack' },
      h('div', { class: 'document-card__head' }, select, icon('documents'), h('h3', { class: 'card__title' }, title)),
      h('p', { class: 'document-card__meta' }, doc.code ?? '', ' · ', `v${doc.version}`),
      h(
        'div',
        { class: 'document-card__badges' },
        statusBadge(doc),
        badge({ label: labelOf(settings.types, doc.type), tone: 'info' }),
        confidentialityBadge(doc.confidentiality),
      ),
      h(
        'dl',
        { class: 'facts' },
        h('dt', {}, 'Projet'),
        h('dd', {}, projects[doc.projectId]?.name ?? '—'),
        h('dt', {}, 'Phase'),
        h('dd', {}, doc.phase ?? '—'),
        h('dt', {}, 'Mis à jour'),
        h('dd', {}, formatDate(doc.updatedAt)),
        h('dt', {}, 'Responsable'),
        h('dd', {}, people[doc.ownerId] ?? '—'),
      ),
      h(
        'div',
        { class: 'toolbar' },
        button({
          label: 'Ouvrir',
          variant: 'secondary',
          attrs: { 'data-action': 'open', 'aria-label': `Ouvrir « ${doc.title} »` },
          onClick: () => (globalThis.location.hash = `#/documents/${doc.id}`),
        }),
        onToggleFavorite
          ? button({
              label: favorite ? 'Retirer des favoris' : 'Ajouter aux favoris',
              variant: 'ghost',
              icon: favorite ? 'etoile-pleine' : 'etoile',
              attrs: {
                'data-action': 'favorite',
                'aria-pressed': String(favorite),
                'aria-label': `${favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} : ${doc.title}`,
              },
              onClick: onToggleFavorite,
            })
          : null,
      ),
    ),
  );
}
