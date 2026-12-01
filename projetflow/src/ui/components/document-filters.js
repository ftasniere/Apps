import { h, uniqueId } from '../../core/dom.js';
import { CONFIDENTIALITY_LEVELS, DOC_STATUSES, PHASES_FOR_FILTER } from '../../modules/documents/document-model.js';
import { button } from './button.js';
import { optionsOf } from './document-ui.js';

const SORTS = [
  ['relevance', 'Pertinence'],
  ['date', 'Date de mise à jour'],
  ['title', 'Titre'],
  ['version', 'Version'],
  ['type', 'Type'],
  ['status', 'Statut'],
];

const csv = (text) =>
  String(text ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

/**
 * Formulaire de recherche et de filtres : texte, projet, type, catégorie, phase, statut, version, personnes, dates, tag, mot-clé,
 * confidentialité. Retourne `{ element, read }` ; `read()` produit les critères pour `service.list`.
 * @param {{ projects: Record<string, {name:string}>, people: Record<string,string>, settings: object, criteria: object, scoped: boolean,
 *   advanced?: boolean, onApply: (criteria: object) => void, onReset: () => void }} options
 */
export function documentFilters({ projects, people, settings, criteria, scoped, advanced = false, onApply, onReset }) {
  const f = criteria.filters ?? {};
  const field = (label, control) => {
    const id = uniqueId('df');
    control.id = id;
    return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), control);
  };
  const select = (name, options, value, empty = 'Tous') =>
    h(
      'select',
      { class: 'input', name },
      h('option', { value: '' }, empty),
      ...options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)),
    );
  const input = (name, value = '', type = 'text', attrs = {}) =>
    h('input', { class: 'input', name, type, value, autocomplete: 'off', ...attrs });
  const personOptions = Object.entries(people).map(([value, label]) => ({ value, label }));
  const projectOptions = Object.entries(projects).map(([value, p]) => ({ value, label: `${p.code ?? ''} ${p.name}`.trim() }));

  const form = h(
    'form',
    {
      class: 'filters stack',
      role: 'search',
      'aria-label': 'Recherche et filtres des documents',
      onSubmit: (e) => (e.preventDefault(), onApply(read())),
    },
    h(
      'div',
      { class: 'form-grid' },
      field('Rechercher (titre, description, tags, mots-clés, contenu)', input('text', criteria.text ?? '', 'search')),
      field(
        'Trier par',
        select(
          'sortKey',
          SORTS.map(([value, label]) => ({ value, label })),
          criteria.sort?.key ?? (criteria.text ? 'relevance' : 'date'),
          'Par défaut',
        ),
      ),
    ),
    h(
      'details',
      { open: advanced },
      h('summary', {}, 'Plus de filtres'),
      h(
        'div',
        { class: 'form-grid' },
        scoped ? null : field('Projet', select('projectId', projectOptions, f.projectIds?.[0])),
        field('Type', select('type', optionsOf(settings.types), f.types?.[0])),
        field('Catégorie', select('category', optionsOf(settings.categories), f.categories?.[0])),
        field('Phase', select('phase', PHASES_FOR_FILTER, f.phases?.[0])),
        field(
          'Statut',
          select(
            'status',
            DOC_STATUSES.filter((s) => s.code !== 'deleted').map((s) => ({ value: s.code, label: s.label })),
            f.statuses?.[0],
          ),
        ),
        field('Version', input('version', f.versions?.[0] ?? '')),
        field('Auteur', select('authorId', personOptions, f.authorId)),
        field('Relecteur', select('reviewerId', personOptions, f.reviewerId)),
        field('Validateur', select('validatorId', personOptions, f.validatorId)),
        field('Responsable', select('ownerId', personOptions, f.ownerId)),
        field('Mis à jour à partir du', input('from', f.from ?? '', 'date')),
        field('Mis à jour jusqu’au', input('to', f.to ?? '', 'date')),
        field('Tag', input('tag', f.tags?.[0] ?? '')),
        field('Mot-clé', input('keyword', f.keywords?.[0] ?? '')),
        field(
          'Confidentialité',
          select(
            'confidentiality',
            CONFIDENTIALITY_LEVELS.map((l) => ({ value: l.code, label: l.label })),
            f.confidentiality?.[0],
          ),
        ),
      ),
      h(
        'fieldset',
        { class: 'field' },
        h('legend', { class: 'field__label' }, 'Affichage'),
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'includeArchived', checked: Boolean(f.includeArchived) }),
          ' Inclure les documents archivés',
        ),
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'orphans', checked: Boolean(f.orphans) }),
          ' Documents orphelins seulement (sans lien)',
        ),
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'favorites', checked: Boolean(criteria.favorites) }),
          ' Mes favoris',
        ),
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'recent', checked: Boolean(criteria.recent) }),
          ' Consultés récemment',
        ),
      ),
    ),
    h(
      'div',
      { class: 'toolbar' },
      button({ label: 'Appliquer les filtres', variant: 'primary', type: 'submit', attrs: { 'data-action': 'apply-filters' } }),
      button({ label: 'Réinitialiser', variant: 'ghost', onClick: onReset, attrs: { 'data-action': 'reset-filters' } }),
    ),
  );

  function read() {
    const v = (name) => form.elements[name]?.value ?? '';
    const one = (name) => (v(name) ? [v(name)] : undefined);
    const filters = {
      ...(one('projectId') ? { projectIds: one('projectId') } : scoped && f.projectIds ? { projectIds: f.projectIds } : {}),
      ...(one('type') ? { types: one('type') } : {}),
      ...(one('category') ? { categories: one('category') } : {}),
      ...(one('phase') ? { phases: one('phase') } : {}),
      ...(one('status') ? { statuses: one('status') } : {}),
      ...(v('version') ? { versions: [v('version').trim()] } : {}),
      ...(v('authorId') ? { authorId: v('authorId') } : {}),
      ...(v('reviewerId') ? { reviewerId: v('reviewerId') } : {}),
      ...(v('validatorId') ? { validatorId: v('validatorId') } : {}),
      ...(v('ownerId') ? { ownerId: v('ownerId') } : {}),
      ...(v('from') ? { from: v('from') } : {}),
      ...(v('to') ? { to: v('to') } : {}),
      ...(csv(v('tag')).length ? { tags: csv(v('tag')) } : {}),
      ...(csv(v('keyword')).length ? { keywords: csv(v('keyword')) } : {}),
      ...(one('confidentiality') ? { confidentiality: one('confidentiality') } : {}),
      ...(form.elements.includeArchived?.checked ? { includeArchived: true } : {}),
      ...(form.elements.orphans?.checked ? { orphans: true } : {}),
    };
    const key = v('sortKey');
    return {
      text: v('text').trim(),
      filters,
      ...(key ? { sort: { key, direction: key === 'title' || key === 'type' ? 'asc' : 'desc' } } : {}),
      favorites: Boolean(form.elements.favorites?.checked),
      recent: Boolean(form.elements.recent?.checked),
    };
  }
  return { element: form, read };
}
