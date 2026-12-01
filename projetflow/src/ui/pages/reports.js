import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from '../components/button.js';
import { card } from '../components/card.js';
import { criteriaForm, reportView } from '../components/report-builder.js';
import { dataError, loadingBlock } from './page-helpers.js';
import { portfolioNav } from './portfolio-dashboard.js';

/** Écran Rapports : type de rapport + filtres → génération à l'écran (avancement, risques, budget, décisions) et export. */
export function createReportsPage({ service, reports, exports, download, auth, notifier, router }) {
  return function render() {
    const state = { type: 'progress', criteria: {} };
    const filtersHost = h('div', {});
    const out = h('div', { class: 'stack', 'aria-live': 'polite' });
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Rapports'), portfolioNav('/rapports'), filtersHost, out);
    const notify = (level, message) => notifier.notify({ level, message });

    async function generate() {
      try {
        const report = await reports.generate(state.type, state.criteria);
        replace(
          out,
          h(
            'div',
            { class: 'toolbar' },
            ...exports.formats
              .filter(() => auth.can('projects.export'))
              .map((f) =>
                button({ label: `Exporter en ${f.label}`, attrs: { 'data-action': `export-${f.code}` }, onClick: () => doExport(f.code) }),
              ),
          ),
          reportView(report),
        );
      } catch (error) {
        replace(out, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    async function doExport(format) {
      try {
        const file = await exports.exportReport(state.type, format, state.criteria);
        download(file);
        notify('success', `Export ${format.toUpperCase()} généré (${file.count} ligne(s)).`);
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    }
    async function init() {
      try {
        const [lists, views] = await Promise.all([service.lists(), service.listViews('reports')]);
        const typeSelect = h(
          'label',
          {},
          'Type de rapport : ',
          h(
            'select',
            {
              class: 'input',
              name: 'reportType',
              'aria-label': 'Type de rapport',
              onChange: (e) => ((state.type = e.target.value), generate()),
            },
            ...reports.types.map((t) => h('option', { value: t.code, selected: t.code === state.type }, t.label)),
          ),
        );
        replace(
          filtersHost,
          criteriaForm({
            lists,
            criteria: state.criteria,
            views,
            extra: [typeSelect],
            canSave: auth.can('portfolio.manage'),
            onApply: (criteria) => ((state.criteria = criteria), init(), generate()),
            onPickView: (view) => ((state.criteria = view.criteria), init(), generate()),
            onSaveView: async ({ name, shared }, criteria) => {
              await service.saveView({ name, kind: 'reports', criteria, shared });
              notify('success', 'Filtre enregistré.');
              await init();
            },
          }),
        );
        await generate();
      } catch (error) {
        replace(out, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    replace(out, loadingBlock());
    init();
    return root;
  };
}

/** Centre d'export : une grille type de rapport × format ; chaque export est journalisé. */
export function createExportCenterPage({ service, reports, exports, download, auth, notifier, router }) {
  return function render() {
    const state = { criteria: {} };
    const filtersHost = h('div', {});
    const grid = h('div', { class: 'stack' });
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Centre d’export'), portfolioNav('/rapports/exports'), filtersHost, grid);
    const notify = (level, message) => notifier.notify({ level, message });
    const canExport = auth.can('projects.export');

    async function run(type, format) {
      try {
        const file = await exports.exportReport(type, format, state.criteria);
        download(file);
        notify('success', `${file.filename} : ${file.count} ligne(s), export journalisé.`);
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    }
    async function init() {
      try {
        const [lists, views] = await Promise.all([service.lists(), service.listViews('reports')]);
        replace(
          filtersHost,
          criteriaForm({
            lists,
            criteria: state.criteria,
            views,
            onApply: (criteria) => ((state.criteria = criteria), init()),
            onPickView: (view) => ((state.criteria = view.criteria), init()),
          }),
        );
        replace(
          grid,
          h(
            'p',
            { class: 'field__hint' },
            'Les exports portent sur les projets que votre profil peut consulter, avec les filtres ci-dessus. Chaque export est enregistré dans le journal.',
          ),
          ...reports.types.map((t) =>
            card({
              title: t.label,
              headingLevel: 2,
              children: [
                h(
                  'div',
                  { class: 'toolbar' },
                  ...exports.formats.map((f) =>
                    button({
                      label: f.label,
                      disabled: !canExport,
                      attrs: { 'aria-label': `${t.label} : exporter en ${f.label}`, 'data-export': `${t.code}-${f.code}` },
                      onClick: () => run(t.code, f.code),
                    }),
                  ),
                ),
              ],
            }),
          ),
        );
      } catch (error) {
        replace(grid, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    replace(grid, loadingBlock());
    init();
    return root;
  };
}
