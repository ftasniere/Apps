import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { card } from '../components/card.js';
import { field, governanceForm, optional, resourceOptions, selectField, textareaField } from '../components/governance-fields.js';
import { portfolioCard } from '../components/portfolio-card.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, loadingBlock } from './page-helpers.js';
import { portfolioNav } from './portfolio-dashboard.js';

/** Liste des portefeuilles, programmes et initiatives ; référentiels (directions, objectifs stratégiques) pour l'Administrateur. */
export function createPortfolioListPage({ service, listResources, auth, notifier, router, onDataChanged }) {
  return function render() {
    const body = h('div', { class: 'stack' }, loadingBlock());
    const root = h(
      'div',
      { class: 'stack' },
      h('h1', {}, 'Portefeuilles, programmes et initiatives'),
      portfolioNav('/portefeuille/liste'),
      body,
    );
    const notify = (level, message) => notifier.notify({ level, message });
    const done = (success) => async () => {
      notify('success', success);
      await refresh();
    };

    async function refresh() {
      try {
        const [portfolios, programs, initiatives, directions, objectives, resources] = await Promise.all([
          service.listPortfolios({ includeArchived: true }),
          service.listPrograms(),
          service.listInitiatives(),
          service.listDirections(),
          service.listObjectives(),
          listResources(),
        ]);
        const names = new Map(resources.map((r) => [r.id, r.displayName]));
        const canManage = auth.can('portfolio.manage');
        const isAdmin = auth.can('settings.global.update');

        const newPortfolio = () =>
          governanceForm({
            title: 'Nouveau portefeuille',
            submitLabel: 'Créer',
            fields: [
              field({ label: 'Nom', name: 'name', required: true, autocomplete: 'off' }),
              selectField({ label: 'Responsable', name: 'ownerId', options: resourceOptions(resources), empty: '—' }),
              field({ label: 'Année', name: 'year', type: 'number' }),
              textareaField({ label: 'Description', name: 'description', rows: 2 }),
            ],
            onSubmit: async (v) => {
              await service.createPortfolio({
                name: v.name,
                ownerId: optional(v.ownerId),
                year: v.year ? Number(v.year) : undefined,
                description: optional(v.description),
              });
              await done('Portefeuille créé.')();
            },
          });
        const newProgram = () =>
          governanceForm({
            title: 'Nouveau programme',
            submitLabel: 'Créer',
            fields: [
              field({ label: 'Nom', name: 'name', required: true, autocomplete: 'off' }),
              selectField({
                label: 'Portefeuille',
                name: 'portfolioId',
                options: portfolios.filter((p) => p.status !== 'archived').map((p) => ({ value: p.id, label: p.name })),
                empty: 'Choisir…',
                required: true,
              }),
              selectField({ label: 'Responsable', name: 'ownerId', options: resourceOptions(resources), empty: '—' }),
            ],
            onSubmit: async (v) => {
              await service.createProgram({ name: v.name, portfolioId: optional(v.portfolioId), ownerId: optional(v.ownerId) });
              await done('Programme créé.')();
            },
          });
        const newInitiative = () =>
          governanceForm({
            title: 'Nouvelle initiative',
            submitLabel: 'Créer',
            fields: [
              field({ label: 'Nom', name: 'name', required: true, autocomplete: 'off' }),
              selectField({
                label: 'Programme',
                name: 'programId',
                options: programs.map((p) => ({ value: p.id, label: p.name })),
                empty: 'Choisir…',
                required: true,
              }),
            ],
            onSubmit: async (v) => {
              await service.createInitiative({ name: v.name, programId: optional(v.programId) });
              await done('Initiative créée.')();
            },
          });
        const remove = (title, message, task, success) =>
          confirmDialog({
            title,
            message,
            confirmLabel: 'Supprimer',
            danger: true,
            onConfirm: async () => {
              await task();
              notify('success', success);
              await refresh();
            },
          });

        const adminAdd = (kind) =>
          governanceForm({
            title: kind === 'direction' ? 'Nouvelle direction' : 'Nouvel objectif stratégique',
            submitLabel: 'Créer',
            fields:
              kind === 'direction'
                ? [field({ label: 'Nom', name: 'name', required: true, autocomplete: 'off' })]
                : [
                    field({ label: 'Libellé', name: 'label', required: true, autocomplete: 'off' }),
                    field({ label: 'Poids (1 à 10)', name: 'weight', type: 'number', value: '5', required: true }),
                  ],
            onSubmit: async (v) => {
              if (kind === 'direction') await service.createDirection({ name: v.name });
              else await service.createObjective({ label: v.label, weight: Number(v.weight) });
              await done(kind === 'direction' ? 'Direction créée.' : 'Objectif créé.')();
            },
          });
        const archiveBtn = (label, task, success) =>
          button({
            label: 'Archiver',
            attrs: { 'aria-label': `Archiver ${label}` },
            onClick: async () => {
              try {
                await task();
                notify('success', success);
                await refresh();
              } catch (e) {
                notify('error', toUserMessage(e));
              }
            },
          });

        replace(
          body,
          h(
            'div',
            { class: 'toolbar' },
            canManage
              ? button({
                  label: 'Nouveau portefeuille',
                  variant: 'primary',
                  onClick: newPortfolio,
                  attrs: { 'data-action': 'new-portfolio' },
                })
              : null,
            canManage ? button({ label: 'Nouveau programme', onClick: newProgram, attrs: { 'data-action': 'new-program' } }) : null,
            canManage ? button({ label: 'Nouvelle initiative', onClick: newInitiative, attrs: { 'data-action': 'new-initiative' } }) : null,
          ),
          portfolios.length
            ? h(
                'div',
                { class: 'project-grid', role: 'list', 'aria-label': 'Portefeuilles' },
                ...portfolios.map((p) => h('div', { role: 'listitem' }, portfolioCard({ portfolio: p, ownerName: names.get(p.ownerId) }))),
              )
            : h('p', { class: 'empty' }, canManage ? 'Aucun portefeuille : créez le premier.' : 'Aucun portefeuille.'),
          card({
            title: 'Programmes',
            children: [
              table({
                caption: 'Programmes',
                emptyText: 'Aucun programme.',
                rows: programs,
                columns: [
                  { key: 'name', label: 'Programme' },
                  { key: 'portfolio', label: 'Portefeuille', render: (p) => portfolios.find((x) => x.id === p.portfolioId)?.name ?? '—' },
                  { key: 'owner', label: 'Responsable', render: (p) => names.get(p.ownerId) ?? '—' },
                  {
                    key: 'initiatives',
                    label: 'Initiatives',
                    render: (p) =>
                      initiatives
                        .filter((i) => i.programId === p.id)
                        .map((i) => i.name)
                        .join(', ') || '—',
                  },
                  {
                    key: 'actions',
                    label: 'Action',
                    render: (p) =>
                      canManage
                        ? button({
                            label: 'Supprimer',
                            variant: 'ghost',
                            attrs: { 'aria-label': `Supprimer le programme ${p.name}` },
                            onClick: () =>
                              remove(
                                'Supprimer le programme',
                                `Supprimer « ${p.name} » ?`,
                                () => service.removeProgram(p.id),
                                'Programme supprimé.',
                              ),
                          })
                        : '—',
                  },
                ],
              }),
            ],
          }),
          card({
            title: 'Directions et objectifs stratégiques',
            children: [
              isAdmin
                ? h(
                    'div',
                    { class: 'toolbar' },
                    button({
                      label: 'Nouvelle direction',
                      onClick: () => adminAdd('direction'),
                      attrs: { 'data-action': 'new-direction' },
                    }),
                    button({
                      label: 'Nouvel objectif stratégique',
                      onClick: () => adminAdd('objective'),
                      attrs: { 'data-action': 'new-objective' },
                    }),
                  )
                : h('p', { class: 'field__hint' }, 'Référentiels gérés par l’Administrateur.'),
              table({
                caption: 'Directions',
                emptyText: 'Aucune direction.',
                rows: directions,
                columns: [
                  { key: 'name', label: 'Direction' },
                  {
                    key: 'a',
                    label: 'Action',
                    render: (d) => (isAdmin ? archiveBtn(d.name, () => service.archiveDirection(d.id), 'Direction archivée.') : '—'),
                  },
                ],
              }),
              table({
                caption: 'Objectifs stratégiques',
                emptyText: 'Aucun objectif stratégique.',
                rows: objectives,
                columns: [
                  { key: 'label', label: 'Objectif' },
                  { key: 'weight', label: 'Poids', render: (o) => badge({ label: String(o.weight), tone: 'info' }) },
                  {
                    key: 'a',
                    label: 'Action',
                    render: (o) => (isAdmin ? archiveBtn(o.label, () => service.archiveObjective(o.id), 'Objectif archivé.') : '—'),
                  },
                ],
              }),
            ],
          }),
        );
      } catch (error) {
        replace(body, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (domain === 'portfolio' || domain === 'projects') refresh();
    });
    refresh();
    return root;
  };
}
