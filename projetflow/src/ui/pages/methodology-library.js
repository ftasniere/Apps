/**
 * Bibliothèque des fiches méthode (cartes ou tableau) et recherche avancée : texte (ET / OU / « - » exclusion / « expression »),
 * filtres, tri, pagination progressive, favoris, récents, historique de recherche et filtres enregistrés (locaux au poste),
 * actions groupées et export.
 */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { STATUSES } from '../../modules/methodology/methodology-model.js';
import { button } from '../components/button.js';
import { selectField } from '../components/governance-fields.js';
import { methodsNav, optionsOf, statusBadge, labelIn } from '../components/methodology-ui.js';
import { table } from '../components/table.js';
import { dataError, formatDate, loadingBlock } from './page-helpers.js';

const PAGE_SIZE = 20;
const SORTS = [
  ['relevance', 'Pertinence'],
  ['title', 'Titre'],
  ['updatedAt', 'Date de mise à jour'],
  ['popularity', 'Popularité'],
  ['category', 'Catégorie'],
];
const FILTERS = [
  ['phases', 'phases', 'Phase'],
  ['categories', 'categories', 'Catégorie'],
  ['types', 'types', 'Type'],
  ['maturityLevels', 'maturityLevels', 'Maturité'],
  ['roles', 'roles', 'Rôle'],
  ['deliverables', 'deliverables', 'Livrable'],
  ['tools', 'tools', 'Outil'],
  ['standards', 'standards', 'Norme'],
];

export function createMethodologyLibraryPage({ methods, prefs, auth, notifier, download, router, mode = 'library' }) {
  return function render() {
    const state = {
      text: '',
      filters: {},
      sort: 'relevance',
      size: PAGE_SIZE,
      view: 'cards',
      selected: new Set(),
      favorites: [],
      onlyFavorites: false,
      onlyRecent: false,
      directory: null,
    };
    const notify = (level, message) => notifier.notify({ level, message });
    const summary = h('p', { role: 'status', 'data-role': 'result-count' });
    const results = h('div', { 'data-role': 'results' }, loadingBlock());
    const bulk = h('div', { 'data-role': 'bulk' });
    const side = h('div', { class: 'stack' });
    const canBulk = auth.can('methodology.publish');

    async function criteria() {
      let ids = null;
      if (state.onlyFavorites) ids = state.favorites;
      if (state.onlyRecent) {
        const recent = await prefs.recent();
        ids = ids ? ids.filter((i) => recent.includes(i)) : recent;
      }
      return {
        text: state.text,
        sort: state.sort,
        filters: { ...state.filters, ...(ids ? { ids } : {}) },
        localViews: await prefs.views(),
      };
    }

    async function load() {
      try {
        state.favorites = await prefs.favorites();
        const c = await criteria();
        const list = await methods.cards.list(c, { page: 1, size: state.size });
        summary.textContent = `${list.total} fiche(s) trouvée(s).`;
        renderResults(list);
        renderBulk();
        if (state.text) await prefs.noteSearch(state.text);
      } catch (error) {
        replace(results, dataError(error));
      }
    }

    const toggleFavorite = (card) => async () => {
      const on = await prefs.toggleFavorite(card.id);
      notify('info', on ? 'Ajoutée aux favoris.' : 'Retirée des favoris.');
      await load();
    };
    const pick = (card) => (event) => {
      if (event.target.checked) state.selected.add(card.id);
      else state.selected.delete(card.id);
      renderBulk();
    };
    const checkbox = (card) =>
      canBulk
        ? h('input', {
            type: 'checkbox',
            checked: state.selected.has(card.id),
            'aria-label': `Sélectionner « ${card.title} »`,
            onChange: pick(card),
          })
        : null;

    function cardTile(card) {
      const lists = state.directory.taxonomy.lists;
      return h(
        'article',
        { class: 'card', 'data-card-id': card.id },
        h(
          'div',
          { class: 'toolbar' },
          checkbox(card),
          h('span', { class: 'muted' }, card.code),
          statusBadge(card),
          h('span', { class: 'muted' }, `v${card.version}`),
        ),
        h('h2', {}, h('a', { href: `#/methodes/${card.id}` }, card.title)),
        h('p', {}, card.shortDescription),
        h(
          'p',
          { class: 'muted' },
          `${labelIn(lists.phases, card.phase)} · ${labelIn(lists.categories, card.category)} · ${labelIn(lists.types, card.type)}`,
        ),
        button({
          label: state.favorites.includes(card.id) ? 'Retirer des favoris' : 'Ajouter aux favoris',
          variant: 'ghost',
          onClick: toggleFavorite(card),
          attrs: { 'data-action': 'favorite', 'aria-pressed': String(state.favorites.includes(card.id)) },
        }),
      );
    }

    function renderResults(list) {
      if (!list.items.length)
        return replace(
          results,
          h('p', { class: 'empty', 'data-role': 'empty' }, 'Aucune fiche ne correspond. Modifiez la recherche ou les filtres.'),
        );
      const lists = state.directory.taxonomy.lists;
      const body =
        state.view === 'cards'
          ? h(
              'div',
              { class: 'project-grid', role: 'list', 'aria-label': 'Fiches méthode' },
              ...list.items.map((c) => h('div', { role: 'listitem' }, cardTile(c))),
            )
          : table({
              caption: 'Fiches méthode',
              columns: [
                ...(canBulk ? [{ key: 'sel', label: 'Sél.', render: checkbox }] : []),
                { key: 'code', label: 'Code' },
                { key: 'title', label: 'Titre', render: (c) => h('a', { href: `#/methodes/${c.id}` }, c.title) },
                { key: 'phase', label: 'Phase', render: (c) => labelIn(lists.phases, c.phase) },
                { key: 'category', label: 'Catégorie', render: (c) => labelIn(lists.categories, c.category) },
                { key: 'type', label: 'Type', render: (c) => labelIn(lists.types, c.type) },
                { key: 'status', label: 'Statut', render: statusBadge },
                { key: 'updatedAt', label: 'Mise à jour', render: (c) => formatDate(c.updatedAt) },
              ],
              rows: list.items,
            });
      replace(
        results,
        body,
        list.hasMore
          ? button({
              label: `Afficher plus (${list.remaining} restante(s))`,
              onClick: () => {
                state.size += PAGE_SIZE;
                load();
              },
              attrs: { 'data-action': 'more' },
            })
          : null,
      );
    }

    function renderBulk() {
      if (!canBulk || !state.selected.size) return replace(bulk);
      const ids = [...state.selected];
      const reason = h('input', { class: 'input', 'aria-label': 'Motif (archivage)', placeholder: 'Motif', autocomplete: 'off' });
      const category = h(
        'select',
        { class: 'input', 'aria-label': 'Nouvelle catégorie' },
        ...optionsOf(state.directory.taxonomy.lists.categories).map((o) => h('option', { value: o.value }, o.label)),
      );
      const run = (label, task) => async () => {
        try {
          const r = await task();
          notify(
            r.failed.length ? 'warning' : 'success',
            `${label} : ${r.done.length} réussie(s), ${r.failed.length} refusée(s)${r.failed[0] ? ` (${r.failed[0].message})` : ''}.`,
          );
          state.selected.clear();
          await load();
        } catch (error) {
          notify('error', toUserMessage(error));
        }
      };
      replace(
        bulk,
        h(
          'div',
          { class: 'toolbar', role: 'group', 'aria-label': `Actions groupées : ${ids.length} fiche(s) sélectionnée(s)` },
          h('strong', {}, `${ids.length} sélectionnée(s)`),
          button({
            label: 'Publier',
            onClick: run('Publication', () => methods.cards.bulk(ids, 'publish')),
            attrs: { 'data-action': 'bulk-publish' },
          }),
          reason,
          button({
            label: 'Archiver',
            onClick: run('Archivage', () => methods.cards.bulk(ids, 'archive', { reason: reason.value })),
            attrs: { 'data-action': 'bulk-archive' },
          }),
          category,
          button({
            label: 'Changer la catégorie',
            onClick: run('Changement de catégorie', () => methods.cards.bulk(ids, 'category', { category: category.value })),
            attrs: { 'data-action': 'bulk-category' },
          }),
          auth.can('methodology.export')
            ? button({
                label: 'Exporter la sélection',
                icon: 'export',
                onClick: async () => {
                  try {
                    const file = await methods.cards.exportLibrary({ ids });
                    download(file);
                    notify('success', `Export : ${file.count} fiche(s).`);
                  } catch (error) {
                    notify('error', toUserMessage(error));
                  }
                },
                attrs: { 'data-action': 'bulk-export' },
              })
            : null,
        ),
      );
    }

    async function renderSide() {
      const [history, saved] = await Promise.all([prefs.searchHistory(), prefs.savedFilters()]);
      const apply = (criteriaToApply) => {
        state.text = criteriaToApply.text ?? '';
        state.filters = criteriaToApply.filters ?? {};
        state.sort = criteriaToApply.sort ?? 'relevance';
        draw();
      };
      const name = h('input', {
        class: 'input',
        'aria-label': 'Nom du filtre à enregistrer',
        placeholder: 'Nom du filtre',
        autocomplete: 'off',
      });
      replace(
        side,
        h(
          'section',
          { class: 'stack', 'aria-label': 'Historique et filtres enregistrés' },
          h('h2', {}, 'Historique de recherche'),
          history.length
            ? h(
                'ul',
                { class: 'list' },
                ...history.map((t) =>
                  h(
                    'li',
                    {},
                    button({
                      label: t,
                      variant: 'ghost',
                      onClick: () => apply({ text: t, filters: state.filters, sort: state.sort }),
                      attrs: { 'data-action': 'history' },
                    }),
                  ),
                ),
              )
            : h('p', { class: 'muted' }, 'Aucune recherche récente.'),
          history.length
            ? button({
                label: 'Effacer l’historique',
                variant: 'ghost',
                onClick: async () => {
                  await prefs.clearSearchHistory();
                  await renderSide();
                },
                attrs: { 'data-action': 'clear-history' },
              })
            : null,
          h('h2', {}, 'Filtres enregistrés'),
          saved.length
            ? h(
                'ul',
                { class: 'list' },
                ...saved.map((f) =>
                  h(
                    'li',
                    {},
                    button({ label: f.name, variant: 'ghost', onClick: () => apply(f.criteria), attrs: { 'data-action': 'saved-filter' } }),
                    button({
                      label: 'Supprimer',
                      variant: 'ghost',
                      attrs: { 'aria-label': `Supprimer le filtre « ${f.name} »` },
                      onClick: async () => {
                        await prefs.deleteFilter(f.id);
                        await renderSide();
                      },
                    }),
                  ),
                ),
              )
            : h('p', { class: 'muted' }, 'Aucun filtre enregistré.'),
          h(
            'div',
            { class: 'toolbar' },
            name,
            button({
              label: 'Enregistrer ce filtre',
              onClick: async () => {
                try {
                  await prefs.saveFilter(name.value, { text: state.text, filters: state.filters, sort: state.sort });
                  notify('success', 'Filtre enregistré.');
                  await renderSide();
                } catch (error) {
                  notify('error', toUserMessage(error));
                }
              },
              attrs: { 'data-action': 'save-filter' },
            }),
          ),
        ),
      );
    }

    const host = h('div', { class: 'stack' }, loadingBlock());
    function draw() {
      const lists = state.directory.taxonomy.lists;
      const text = h('input', {
        class: 'input',
        type: 'search',
        name: 'text',
        value: state.text,
        'aria-label': 'Rechercher une fiche',
        placeholder: 'Mots-clés : risque ET registre, « plan de projet », -agile',
        autocomplete: 'off',
        list: 'methodology-suggestions',
      });
      const suggestions = h('datalist', { id: 'methodology-suggestions' });
      text.addEventListener('input', async () => {
        const found = await methods.cards.suggestions(text.value).catch(() => []);
        replace(suggestions, ...(found ?? []).map((s) => h('option', { value: s.text })));
      });
      const filterFields = FILTERS.filter(([, list]) => mode === 'search' || ['phases', 'categories', 'types'].includes(list)).map(
        ([key, list, label]) =>
          selectField({ label, name: key, options: optionsOf(lists[list]), value: state.filters[key]?.[0] ?? '', empty: 'Tous' }),
      );
      const status = selectField({
        label: 'Statut',
        name: 'statuses',
        options: STATUSES.filter((s) => s.code !== 'deleted').map((s) => ({ value: s.code, label: s.label })),
        value: state.filters.statuses?.[0] ?? '',
        empty: 'Tous (hors archivées)',
      });
      const sort = selectField({
        label: 'Tri',
        name: 'sort',
        options: SORTS.map(([value, label]) => ({ value, label })),
        value: state.sort,
      });
      const form = h(
        'form',
        {
          class: 'stack',
          role: 'search',
          'aria-label': mode === 'search' ? 'Recherche avancée' : 'Recherche de fiches',
          onSubmit: (event) => {
            event.preventDefault();
            const el = form.elements;
            state.text = el.text.value.trim();
            state.sort = el.sort.value;
            state.filters = {};
            for (const [key] of FILTERS) if (el[key]?.value) state.filters[key] = [el[key].value];
            if (el.statuses.value) state.filters.statuses = [el.statuses.value];
            if (el.includeArchived?.checked) state.filters.includeArchived = true;
            if (el.reviewDue?.checked) state.filters.reviewDue = true;
            state.size = PAGE_SIZE;
            state.selected.clear();
            load();
          },
        },
        h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'methodology-text' }, 'Recherche'), text, suggestions),
        h('div', { class: 'filter-grid' }, ...filterFields, status, sort),
        mode === 'search'
          ? h(
              'div',
              { class: 'toolbar' },
              h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: 'includeArchived' }), ' Inclure les fiches archivées'),
              h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: 'reviewDue' }), ' Fiches à revoir seulement'),
            )
          : null,
        h(
          'div',
          { class: 'toolbar' },
          button({ label: 'Rechercher', variant: 'primary', type: 'submit', attrs: { 'data-action': 'search' } }),
          button({
            label: state.view === 'cards' ? 'Afficher en tableau' : 'Afficher en cartes',
            onClick: () => {
              state.view = state.view === 'cards' ? 'table' : 'cards';
              load();
            },
            attrs: { 'data-action': 'toggle-view' },
          }),
          button({
            label: state.onlyFavorites ? 'Toutes les fiches' : 'Mes favoris',
            onClick: () => {
              state.onlyFavorites = !state.onlyFavorites;
              load();
            },
            attrs: { 'data-action': 'favorites' },
          }),
          button({
            label: state.onlyRecent ? 'Toutes les fiches' : 'Consultées récemment',
            onClick: () => {
              state.onlyRecent = !state.onlyRecent;
              load();
            },
            attrs: { 'data-action': 'recent' },
          }),
          auth.can('methodology.create')
            ? h('a', { class: 'btn btn--secondary', href: '#/methodes/nouvelle', 'data-action': 'new-card' }, 'Nouvelle fiche')
            : null,
          auth.can('methodology.export')
            ? button({
                label: 'Exporter la bibliothèque',
                icon: 'export',
                onClick: async () => {
                  try {
                    const file = await methods.cards.exportLibrary();
                    download(file);
                    notify('success', `Export : ${file.count} fiche(s).`);
                  } catch (error) {
                    notify('error', toUserMessage(error));
                  }
                },
                attrs: { 'data-action': 'export-all' },
              })
            : null,
        ),
      );
      replace(
        host,
        methodsNav(mode === 'search' ? '/methodes/recherche' : '/methodes', auth),
        h('h1', {}, mode === 'search' ? 'Recherche avancée' : 'Boîte à outils méthodologique'),
        form,
        summary,
        bulk,
        results,
        side,
      );
      load();
      renderSide();
    }

    (async () => {
      try {
        state.directory = await methods.cards.directory();
        draw();
      } catch (error) {
        replace(host, dataError(error));
      }
    })();
    void router;
    return host;
  };
}
