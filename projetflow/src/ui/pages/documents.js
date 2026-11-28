/** Bibliothèque documentaire : liste / grille, recherche, filtres, favoris et récents, actions groupées, export des métadonnées. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { labelOf } from '../../modules/documents/document-model.js';
import { button } from '../components/button.js';
import { documentCard } from '../components/document-card.js';
import { documentFilters } from '../components/document-filters.js';
import { confidentialityBadge, statusBadge } from '../components/document-ui.js';
import { icon } from '../icons/icons.js';
import { table } from '../components/table.js';
import { dataError, formatDate, loadingBlock } from './page-helpers.js';

const PAGE_SIZE = 20;
export const DOCUMENT_LINKS = Object.freeze([
  ['/documents', 'Bibliothèque'],
  ['/documents/recherche', 'Recherche avancée'],
  ['/documents/diffusion', 'Diffusion et notifications'],
  ['/documents/modeles', 'Modèles'],
]);

/** Navigation entre les écrans du module (le lien courant est marqué par aria-current). */
export const documentsNav = (current) =>
  h(
    'nav',
    { class: 'toolbar', 'aria-label': 'Écrans des documents' },
    ...DOCUMENT_LINKS.map(([path, label]) =>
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
  );

export function createDocumentsPage({ docs, prefs, auth, notifier, download, onDataChanged, onGenerate, mode = 'library' }) {
  return function render(ctx = { params: {} }) {
    const scopeProject = ctx.params?.id ?? null;
    const state = {
      criteria: { text: '', filters: scopeProject ? { projectIds: [scopeProject] } : {} },
      size: PAGE_SIZE,
      view: 'list',
      selected: new Set(),
      favorites: [],
      directory: null,
      filters: null,
    };
    const filtersHost = h('div');
    const summary = h('p', { role: 'status', 'data-role': 'result-count', class: 'result-count' });
    const bulkHost = h('div', { 'data-role': 'bulk' });
    const results = h('div', { 'data-role': 'results' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    const canWrite = auth.can('documents.update');

    const effective = async () => {
      const { text, filters, sort, favorites, recent } = state.criteria;
      let ids = null;
      if (favorites) ids = state.favorites;
      if (recent) {
        const recents = await prefs.recent();
        ids = ids ? ids.filter((i) => recents.includes(i)) : recents;
      }
      return { text, sort, filters: { ...filters, ...(ids ? { ids } : {}) } };
    };

    const run = (task, success) => async () => {
      try {
        const out = await task();
        if (success) notify('success', typeof success === 'function' ? success(out) : success);
        await load();
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };

    function renderBulk() {
      if (!canWrite || !state.selected.size) return replace(bulkHost);
      const ids = [...state.selected];
      const report = (label) => (r) =>
        r.failed.length
          ? `${label} : ${r.done.length} réussi(s), ${r.failed.length} refusé(s) (${r.failed[0].message})`
          : `${label} : ${r.done.length} document(s).`;
      const owner = h(
        'select',
        { class: 'input', 'aria-label': 'Nouveau responsable' },
        ...state.directory.people.map((p) => h('option', { value: p.id }, p.displayName)),
      );
      const reason = h('input', {
        class: 'input',
        'aria-label': 'Motif (archivage et obsolescence)',
        placeholder: 'Motif',
        autocomplete: 'off',
      });
      replace(
        bulkHost,
        h(
          'div',
          { class: 'toolbar', role: 'group', 'aria-label': `Actions groupées : ${ids.length} document(s) sélectionné(s)` },
          h('strong', {}, `${ids.length} sélectionné(s)`),
          reason,
          button({
            label: 'Archiver',
            onClick: run(() => docs.service.bulkSetStatus(ids, 'archived', { reason: reason.value }), report('Archivage')),
            attrs: { 'data-action': 'bulk-archive' },
          }),
          button({
            label: 'Rendre obsolète',
            onClick: run(() => docs.service.bulkSetStatus(ids, 'obsolete', { reason: reason.value }), report('Obsolescence')),
            attrs: { 'data-action': 'bulk-obsolete' },
          }),
          button({
            label: 'Désarchiver',
            onClick: run(() => docs.service.bulkSetStatus(ids, 'draft'), report('Désarchivage')),
            attrs: { 'data-action': 'bulk-unarchive' },
          }),
          owner,
          button({
            label: 'Attribuer le responsable',
            onClick: run(() => docs.service.assignOwner(ids, owner.value), report('Attribution')),
            attrs: { 'data-action': 'bulk-assign' },
          }),
          button({
            label: 'Exporter la sélection',
            icon: 'export',
            onClick: () => exportAs('csv', ids),
            attrs: { 'data-action': 'bulk-export' },
          }),
        ),
      );
    }

    async function exportAs(format, ids = null) {
      try {
        const criteria = await effective();
        const file = await docs.service.exportMetadata(format, ids ? { ...criteria, filters: { ...criteria.filters, ids } } : criteria);
        download(file);
        notify('success', `Export ${format.toUpperCase()} : ${file.count} document(s).`);
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    }

    const toggleFavorite = (doc) => async () => {
      const on = await prefs.toggleFavorite(doc.id);
      state.favorites = await prefs.favorites();
      notify('info', on ? 'Ajouté aux favoris.' : 'Retiré des favoris.');
      await load();
    };
    const select = (doc) => (on) => {
      if (on) state.selected.add(doc.id);
      else state.selected.delete(doc.id);
      renderBulk();
    };

    function renderResults(list) {
      const settings = state.directory.settings;
      if (!list.items.length) {
        return replace(
          results,
          h('p', { class: 'empty', 'data-role': 'empty' }, 'Aucun document ne correspond. Modifiez la recherche ou les filtres.'),
        );
      }
      const body =
        state.view === 'grid'
          ? h(
              'div',
              { class: 'project-grid', role: 'list', 'aria-label': 'Documents' },
              ...list.items.map((doc) =>
                h(
                  'div',
                  { role: 'listitem' },
                  documentCard({
                    doc,
                    settings,
                    projects: list.projects,
                    people: list.people,
                    favorite: state.favorites.includes(doc.id),
                    selected: state.selected.has(doc.id),
                    onToggleFavorite: toggleFavorite(doc),
                    onSelect: canWrite ? select(doc) : undefined,
                  }),
                ),
              ),
            )
          : table({
              caption: 'Documents',
              columns: [
                ...(canWrite
                  ? [
                      {
                        key: 'sel',
                        label: 'Sél.',
                        render: (d) =>
                          h('input', {
                            type: 'checkbox',
                            checked: state.selected.has(d.id),
                            'aria-label': `Sélectionner « ${d.title} »`,
                            onChange: (e) => select(d)(e.target.checked),
                          }),
                      },
                    ]
                  : []),
                { key: 'title', label: 'Titre', render: (d) => h('a', { href: `#/documents/${d.id}` }, d.title) },
                { key: 'type', label: 'Type', render: (d) => labelOf(settings.types, d.type) },
                { key: 'version', label: 'Version', render: (d) => `v${d.version}` },
                { key: 'status', label: 'Statut', render: (d) => statusBadge(d) },
                ...(scopeProject ? [] : [{ key: 'project', label: 'Projet', render: (d) => list.projects[d.projectId]?.name ?? '—' }]),
                { key: 'phase', label: 'Phase', render: (d) => d.phase ?? '—' },
                { key: 'conf', label: 'Confidentialité', render: (d) => confidentialityBadge(d.confidentiality) },
                { key: 'updatedAt', label: 'Mis à jour', render: (d) => formatDate(d.updatedAt) },
                { key: 'owner', label: 'Responsable', render: (d) => list.people[d.ownerId] ?? '—' },
                {
                  key: 'fav',
                  label: 'Favori',
                  render: (d) =>
                    button({
                      label: state.favorites.includes(d.id) ? 'Retirer' : 'Ajouter',
                      variant: 'ghost',
                      icon: state.favorites.includes(d.id) ? 'etoile-pleine' : 'etoile',
                      attrs: {
                        'data-action': 'favorite',
                        'aria-pressed': String(state.favorites.includes(d.id)),
                        'aria-label': `${state.favorites.includes(d.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'} : ${d.title}`,
                      },
                      onClick: toggleFavorite(d),
                    }),
                },
              ],
              rows: list.items,
            });
      replace(
        results,
        body,
        list.hasMore
          ? button({
              label: `Afficher plus (${list.remaining} restant(s))`,
              variant: 'secondary',
              attrs: { 'data-action': 'more' },
              onClick: () => ((state.size += PAGE_SIZE), load()),
            })
          : null,
      );
    }

    async function load() {
      try {
        const [directory, favorites] = await Promise.all([docs.service.directory(), prefs.favorites()]);
        state.directory = directory;
        state.favorites = favorites;
        const list = await docs.service.list(await effective(), { page: 1, size: state.size });
        summary.textContent = `${list.total} document(s)`;
        if (!state.filters) {
          state.filters = documentFilters({
            projects: list.projects,
            people: list.people,
            settings: directory.settings,
            criteria: state.criteria,
            scoped: Boolean(scopeProject),
            advanced: mode === 'search',
            onApply: (criteria) => ((state.criteria = criteria), (state.size = PAGE_SIZE), load()),
            onReset: () => (
              (state.criteria = { text: '', filters: scopeProject ? { projectIds: [scopeProject] } : {} }),
              (state.size = PAGE_SIZE),
              (state.filters = null),
              load()
            ),
          });
          replace(filtersHost, state.filters.element);
        }
        renderBulk();
        renderResults(list);
      } catch (error) {
        replace(results, dataError(error, { onOpenLocation: () => (globalThis.location.hash = '#/parametres/emplacement') }));
      }
    }

    const viewToggle = h(
      'div',
      { class: 'segmented', role: 'group', 'aria-label': 'Mode d’affichage' },
      ...[
        ['list', 'Liste', 'liste'],
        ['grid', 'Grille', 'grille'],
      ].map(([key, label, iconName]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'segmented__btn',
            'aria-pressed': String(state.view === key),
            'data-view': key,
            onClick: (e) => {
              state.view = key;
              e.currentTarget.parentElement
                .querySelectorAll('button')
                .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === key)));
              load();
            },
          },
          icon(iconName),
          h('span', { class: 'btn__label' }, label),
        ),
      ),
    );

    const newPath = scopeProject ? `#/projets/${scopeProject}/documents/nouveau` : '#/documents/nouveau';
    const root = h(
      'div',
      { class: 'stack', 'data-documents': mode },
      h(
        'h1',
        {},
        mode === 'search' ? 'Recherche avancée de documents' : scopeProject ? 'Documents du projet' : 'Bibliothèque documentaire',
      ),
      documentsNav(mode === 'search' ? '/documents/recherche' : '/documents'),
      h(
        'div',
        { class: 'toolbar' },
        auth.can('documents.create')
          ? h(
              'a',
              { class: 'btn btn--primary', href: newPath, 'data-action': 'new-document' },
              icon('documents'),
              h('span', { class: 'btn__label' }, 'Nouveau document'),
            )
          : null,
        auth.can('documents.templates') && onGenerate
          ? button({
              label: 'Générer depuis un modèle',
              icon: 'documents',
              onClick: () => onGenerate({ projectId: scopeProject }),
              attrs: { 'data-action': 'generate' },
            })
          : null,
        button({ label: 'Exporter en CSV', icon: 'export', onClick: () => exportAs('csv'), attrs: { 'data-action': 'export-csv' } }),
        button({ label: 'Exporter en JSON', icon: 'export', onClick: () => exportAs('json'), attrs: { 'data-action': 'export-json' } }),
        viewToggle,
      ),
      h(
        'p',
        { class: 'field__hint' },
        'ProjetFlow conserve les métadonnées et les références : les fichiers restent dans OneDrive, SharePoint ou Teams.',
      ),
      filtersHost,
      summary,
      bulkHost,
      results,
    );
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['documents', 'projects', 'resources'].includes(domain)) load();
    });
    load();
    return root;
  };
}
