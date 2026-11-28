import { displayValue } from '../../modules/settings/custom-field-rules.js';
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { icon } from '../icons/icons.js';
import { projectCard } from '../components/project-card.js';
import { projectFilters } from '../components/project-filters.js';
import { statusBadge } from '../components/project-badges.js';
import { formatMoney, labelOf, PRIORITIES } from '../../modules/projects/project-model.js';
import { isLate } from '../../modules/projects/project-filters.js';
import { dataError, formatDate, loadingBlock, todayOf } from './page-helpers.js';

const PAGE_SIZE = 20;
const COLUMNS = [
  { key: 'code', label: 'Code' },
  { key: 'name', label: 'Nom' },
  { key: 'status', label: 'Statut' },
  { key: 'priority', label: 'Priorité', optional: true },
  { key: 'manager', label: 'Chef de projet', optional: true },
  { key: 'plannedEnd', label: 'Échéance' },
  { key: 'progress', label: 'Avancement', optional: true },
  { key: 'budget', label: 'Budget prévu', optional: true },
];

/**
 * Liste des projets : recherche, filtres, tri, chargement progressif, vue tableau ou cartes, exports.
 * Aucune dépendance à OneDrive : tout passe par `service`.
 */
export function createProjectListPage({ service, auth, notifier, download, router, onDataChanged, now = Date.now, debounceMs = 250 }) {
  return function render() {
    const today = todayOf(now);
    const state = { criteria: {}, sort: { key: 'name', direction: 'asc' }, page: 1, view: 'list' };
    const filtersHost = h('div');
    const summary = h('p', { role: 'status', 'data-role': 'result-count', class: 'result-count' });
    const results = h('div', { 'data-role': 'results' }, loadingBlock());
    let filters = null;

    const notify = (level, message) => notifier.notify({ level, message });
    const exporter = (format) => async () => {
      try {
        const file = await service.exportAs(format, state.criteria, state.sort);
        download(file);
        notify('success', `Export ${format.toUpperCase()} : ${file.count} projet(s).`);
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };

    const toolbar = h(
      'div',
      { class: 'toolbar' },
      auth.can('projects.create')
        ? h(
            'a',
            { class: 'btn btn--primary', href: '#/projets/nouveau', 'data-action': 'new-project' },
            icon('projet'),
            h('span', { class: 'btn__label' }, 'Nouveau projet'),
          )
        : null,
      h(
        'a',
        { class: 'btn btn--secondary', href: '#/projets/tableau-de-bord' },
        icon('portefeuille'),
        h('span', { class: 'btn__label' }, 'Tableau de bord'),
      ),
      auth.can('projects.export')
        ? button({ label: 'Exporter en CSV', icon: 'export', onClick: exporter('csv'), attrs: { 'data-action': 'export-csv' } })
        : null,
      auth.can('projects.export')
        ? button({ label: 'Exporter en JSON', icon: 'export', onClick: exporter('json'), attrs: { 'data-action': 'export-json' } })
        : null,
    );

    const viewToggle = h(
      'div',
      { class: 'segmented', role: 'group', 'aria-label': 'Mode d’affichage' },
      ...[
        ['list', 'Liste'],
        ['cards', 'Cartes'],
      ].map(([view, label]) =>
        button({
          label,
          variant: state.view === view ? 'primary' : 'secondary',
          attrs: { 'aria-pressed': String(state.view === view), 'data-view': view },
          onClick: () => {
            state.view = view;
            viewToggle.querySelectorAll('button').forEach((b) => {
              const on = b.dataset.view === state.view;
              b.setAttribute('aria-pressed', String(on));
              b.className = `btn btn--${on ? 'primary' : 'secondary'}`;
            });
            refresh();
          },
        }),
      ),
    );

    const sortHeader = (column) => {
      const active = state.sort.key === column.key;
      return h(
        'th',
        {
          scope: 'col',
          class: column.optional ? 'col-optional' : null,
          'aria-sort': active ? (state.sort.direction === 'asc' ? 'ascending' : 'descending') : 'none',
        },
        h(
          'button',
          {
            type: 'button',
            class: 'sort-button',
            'data-sort': column.key,
            onClick: () => {
              state.sort = { key: column.key, direction: active && state.sort.direction === 'asc' ? 'desc' : 'asc' };
              state.page = 1;
              filters?.setSort(state.sort);
              refresh();
            },
          },
          column.label,
          active ? (state.sort.direction === 'asc' ? ' ▲' : ' ▼') : '',
        ),
      );
    };

    const row = (p, names) => {
      const late = isLate(p, today);
      return h(
        'tr',
        { 'data-project-id': p.id },
        h('td', {}, p.code),
        h('th', { scope: 'row' }, h('a', { href: `#/projets/${p.id}` }, p.name)),
        h('td', {}, statusBadge(p.status)),
        h('td', { class: 'col-optional' }, labelOf(PRIORITIES, p.priority)),
        h('td', { class: 'col-optional' }, names[p.managerId] ?? '—'),
        h('td', {}, formatDate(p.plannedEnd), late ? h('strong', { class: 'late' }, ' (en retard)') : null),
        h('td', { class: 'col-optional' }, `${p.progress ?? 0} %`),
        h('td', { class: 'col-optional' }, formatMoney(p.budget?.planned)),
        ...(state.customColumns ?? []).map((d) =>
          h(
            'td',
            { class: 'col-optional', 'data-custom': d.key },
            displayValue(d, p.custom?.[d.key], { valueLists: state.valueLists, resourceNames: state.resourceNames, formatDate }),
          ),
        ),
      );
    };

    function paint(data) {
      summary.textContent = data.total
        ? `${data.total} projet(s) — ${data.shown} affiché(s)`
        : 'Aucun projet ne correspond à la recherche.';
      const more = data.hasMore
        ? button({
            label: `Afficher plus (${data.remaining} restant(s))`,
            onClick: () => {
              state.page += 1;
              refresh();
            },
            attrs: { 'data-action': 'show-more' },
          })
        : null;
      const names = data.resources;
      const body =
        state.view === 'cards'
          ? h(
              'div',
              { class: 'project-grid' },
              ...data.items.map((p) => projectCard({ project: p, managerName: names[p.managerId], today })),
            )
          : h(
              'div',
              { class: 'table-wrap' },
              h(
                'table',
                { class: 'table project-table' },
                h('caption', { class: 'sr-only' }, 'Liste des projets'),
                h(
                  'thead',
                  {},
                  h(
                    'tr',
                    {},
                    ...COLUMNS.map(sortHeader),
                    ...(state.customColumns ?? []).map((d) => h('th', { scope: 'col', class: 'col-optional' }, d.label)),
                  ),
                ),
                h('tbody', {}, ...data.items.map((p) => row(p, names))),
              ),
            );
      replace(
        results,
        data.duplicateCodes.length
          ? alert({
              level: 'warning',
              message: `Codes en double détectés : ${data.duplicateCodes.join(', ')}. Corrigez-les depuis la fiche des projets concernés.`,
            })
          : null,
        data.total ? body : null,
        more,
      );
    }

    async function refresh() {
      try {
        const [data, resources, defs, lists] = await Promise.all([
          service.list(state.criteria, { page: state.page, size: PAGE_SIZE, sort: state.sort }),
          filters ? null : service.listResources(),
          service.listCustomFields({ includeInactive: false }),
          service.listValueLists(),
        ]);
        state.customColumns = defs.filter((d) => d.showInList);
        state.valueLists = lists;
        state.resourceNames = new Map((resources ?? []).map((r) => [r.id, r.displayName]));
        if (!filters) {
          filters = projectFilters({
            criteria: state.criteria,
            sort: state.sort,
            resources: resources ?? [],
            customFields: defs,
            valueLists: lists,
            debounceMs,
            onChange: ({ criteria, sort }) => {
              Object.assign(state, { criteria, sort, page: 1 });
              refresh();
            },
          });
          filtersHost.replaceChildren(filters);
        }
        paint(data);
      } catch (error) {
        summary.textContent = '';
        results.replaceChildren(dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    const root = h(
      'div',
      { class: 'stack' },
      h('div', { class: 'page-header' }, h('h1', {}, 'Projets'), viewToggle),
      toolbar,
      filtersHost,
      summary,
      results,
    );
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (domain === 'projects' || domain === 'resources') refresh();
    });
    refresh();
    return root;
  };
}
