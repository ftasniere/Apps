/** Éléments partagés des écrans « boîte à outils méthodologique » : badges, navigation, rendu SÛR des blocs de contenu, listes. */
import { h } from '../../core/dom.js';
import { safeHref } from '../../core/safe-link.js';
import { STATUSES, labelOf } from '../../modules/methodology/methodology-model.js';
import { badge } from './badge.js';

const TONE = {
  draft: 'neutral',
  in_review: 'info',
  to_validate: 'warning',
  validated: 'success',
  published: 'success',
  obsolete: 'warning',
  archived: 'neutral',
  deleted: 'danger',
};
/** Le statut est toujours un libellé (jamais la couleur seule) ; « à revoir » est ajouté en clair. */
export const statusBadge = (card) =>
  badge({
    label: `${labelOf(STATUSES, card.status)}${card.reviewDue ? ' — à revoir' : ''}`,
    tone: card.reviewDue ? 'warning' : (TONE[card.status] ?? 'neutral'),
  });

export const METHOD_LINKS = Object.freeze([
  ['/methodes', 'Bibliothèque', 'methodology.read'],
  ['/methodes/recherche', 'Recherche avancée', 'methodology.read'],
  ['/methodes/recommandations', 'Recommandations', 'methodology.read'],
  ['/methodes/tableau-de-bord', 'Utilisation', 'methodology.read'],
  ['/methodes/modeles', 'Modèles', 'methodology.read'],
]);
/** Navigation entre les écrans du module (le lien courant est marqué par aria-current). */
export const methodsNav = (current, auth) =>
  h(
    'nav',
    { class: 'toolbar', 'aria-label': 'Écrans de la boîte à outils méthodologique' },
    ...METHOD_LINKS.filter(([, , permission]) => auth.can(permission)).map(([path, label]) =>
      h(
        'a',
        {
          class: path === current ? 'btn btn--primary' : 'btn btn--secondary',
          href: `#${path}`,
          'aria-current': path === current ? 'page' : null,
        },
        label,
      ),
    ),
    auth.can('methodology.taxonomy')
      ? h('a', { class: 'btn btn--secondary', href: '#/parametres/methodes' }, 'Taxonomie et réglages')
      : null,
  );

export const optionsOf = (items) => items.filter((i) => i.active !== false).map((i) => ({ value: i.code, label: i.label }));
export const labelIn = (items, code) => items?.find((i) => i.code === code)?.label ?? code ?? '—';
export const labelsIn = (items, codes) => (codes ?? []).map((c) => labelIn(items, c)).join(', ') || '—';

/** Liste à puces SÛRE (texte seulement). */
export const bullets = (items, empty = 'Non renseigné.') =>
  items?.length ? h('ul', { class: 'list' }, ...items.map((i) => h('li', {}, String(i)))) : h('p', { class: 'muted' }, empty);

/** Blocs de contenu JSON → DOM : jamais d'HTML, chaque texte est un nœud texte. */
export function renderBlocks(blocks = []) {
  return h(
    'div',
    { class: 'stack' },
    ...blocks.map((b) => {
      if (b.type === 'heading') return h('h4', {}, b.text);
      if (b.type === 'list') return h('ul', { class: 'list' }, ...(b.items ?? []).map((i) => h('li', {}, i)));
      if (b.type === 'note') return h('p', { class: 'note', role: 'note' }, h('strong', {}, 'Remarque : '), b.text);
      return h('p', {}, b.text);
    }),
  );
}

/** Lien externe : http(s) seulement, nouvel onglet sans référent ; sinon texte inerte signalé. */
export function externalLink(url, text) {
  const href = safeHref(url);
  return href
    ? h(
        'a',
        { href, target: '_blank', rel: 'noopener noreferrer' },
        text || href,
        h('span', { class: 'visually-hidden' }, ' (s’ouvre dans un nouvel onglet)'),
      )
    : h('span', {}, `${text || url} (lien non autorisé)`);
}
