import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { card } from '../components/card.js';
import { governanceForm, optional, selectField } from '../components/governance-fields.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { table } from '../components/table.js';
import { STATUSES, formatMoney, labelOf } from '../../modules/projects/project-model.js';
import { confirmDialog, dataError, loadingBlock } from './page-helpers.js';
import { portfolioNav } from './portfolio-dashboard.js';

const money = (budget, key) => {
  const list = Object.keys(budget);
  return list.length ? list.map((c) => formatMoney({ amountMinor: budget[c][key], currency: c })).join(' · ') : '—';
};

/** Fiche d'un portefeuille : indicateurs, programmes, projets rattachés (rattacher / détacher). */
export function createPortfolioDetailPage({ service, auth, notifier, router, onDataChanged }) {
  return function render(ctx) {
    const id = ctx.params.id;
    const body = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, portfolioNav(''), body);
    const notify = (level, message) => notifier.notify({ level, message });

    async function refresh() {
      try {
        const [lists, overview] = await Promise.all([service.lists(), service.overview({ portfolioId: id })]);
        const all = await service.listPortfolios({ includeArchived: true });
        const portfolio = all.find((p) => p.id === id);
        if (!portfolio)
          return replace(
            body,
            alert({ level: 'error', message: 'Portefeuille introuvable.' }),
            h('a', { href: '#/portefeuille/liste' }, '← Retour à la liste'),
          );
        const { kpis: k, rows } = overview;
        const programs = lists.programs.filter((p) => p.portfolioId === id);
        const linkable = lists.projects.filter((p) => p.status !== 'archived' && !rows.some((r) => r.project.id === p.id));
        const canManage = auth.can('portfolio.manage') && portfolio.status !== 'archived';
        const link = () =>
          governanceForm({
            title: 'Rattacher un projet',
            submitLabel: 'Rattacher',
            fields: [
              selectField({
                label: 'Projet',
                name: 'projectId',
                options: linkable.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
                empty: 'Choisir…',
                required: true,
              }),
              selectField({
                label: 'Programme',
                name: 'programId',
                options: programs.map((p) => ({ value: p.id, label: p.name })),
                empty: '—',
              }),
              selectField({
                label: 'Initiative',
                name: 'initiativeId',
                options: lists.initiatives
                  .filter((i) => programs.some((p) => p.id === i.programId))
                  .map((i) => ({ value: i.id, label: i.name })),
                empty: '—',
              }),
              selectField({
                label: 'Direction',
                name: 'directionId',
                options: lists.directions.map((d) => ({ value: d.id, label: d.name })),
                empty: '—',
              }),
              h(
                'fieldset',
                { class: 'field' },
                h('legend', { class: 'field__label' }, 'Objectifs stratégiques'),
                ...lists.objectives.map((o) =>
                  h(
                    'label',
                    { class: 'checkbox' },
                    h('input', { type: 'checkbox', name: `obj.${o.id}` }),
                    ` ${o.label} (poids ${o.weight})`,
                  ),
                ),
              ),
            ],
            onSubmit: async (v) => {
              await service.link(v.projectId, {
                portfolioId: id,
                programId: optional(v.programId),
                initiativeId: optional(v.initiativeId),
                directionId: optional(v.directionId),
                objectiveIds: lists.objectives.filter((o) => v[`obj.${o.id}`]).map((o) => o.id),
              });
              notify('success', 'Projet rattaché.');
              await refresh();
            },
          });
        replace(
          body,
          h('p', {}, h('a', { href: '#/portefeuille/liste' }, '← Portefeuilles')),
          h('h1', {}, portfolio.name, ' ', portfolio.status === 'archived' ? badge({ label: 'Archivé' }) : null),
          portfolio.description ? h('p', {}, portfolio.description) : null,
          h(
            'div',
            { class: 'toolbar' },
            canManage
              ? button({
                  label: 'Rattacher un projet',
                  variant: 'primary',
                  onClick: link,
                  attrs: { 'data-action': 'link-project' },
                  disabled: !linkable.length,
                })
              : null,
            canManage
              ? button({
                  label: 'Archiver le portefeuille',
                  variant: 'danger',
                  attrs: { 'data-action': 'archive-portfolio' },
                  onClick: () =>
                    confirmDialog({
                      title: 'Archiver le portefeuille',
                      message: `Archiver « ${portfolio.name} » ? Ses rattachements sont conservés ; aucun projet n’est supprimé.`,
                      confirmLabel: 'Archiver',
                      onConfirm: async () => {
                        await service.archivePortfolio(id);
                        notify('success', 'Portefeuille archivé.');
                        await refresh();
                      },
                    }),
                })
              : null,
          ),
          kpiGrid(
            [
              kpiCard({ id: 'total', label: 'Projets', value: k.total }),
              kpiCard({ id: 'planned', label: 'Budget prévu', value: money(k.budget, 'planned') }),
              kpiCard({ id: 'spent', label: 'Budget consommé', value: money(k.budget, 'spent') }),
              kpiCard({
                id: 'progress',
                label: 'Avancement pondéré',
                value: k.progress.weighted === null ? '—' : `${k.progress.weighted} %`,
              }),
              kpiCard({ id: 'late', label: 'En retard', value: k.late, tone: k.late ? 'danger' : 'success' }),
              kpiCard({
                id: 'critical-risks',
                label: 'Risques critiques',
                value: k.criticalRisks,
                tone: k.criticalRisks ? 'danger' : 'neutral',
              }),
              kpiCard({ id: 'pending-decisions', label: 'Décisions en attente', value: k.pendingDecisions }),
              kpiCard({ id: 'value', label: 'Valeur stratégique', value: k.strategicValue }),
            ],
            'Indicateurs du portefeuille',
          ),
          card({
            title: 'Programmes',
            children: [
              h(
                'ul',
                {},
                ...(programs.length
                  ? programs.map((p) => h('li', {}, `${p.name} (${rows.filter((r) => r.entry?.programId === p.id).length} projet(s))`))
                  : [h('li', { class: 'empty' }, 'Aucun programme.')]),
              ),
            ],
          }),
          table({
            caption: 'Projets rattachés',
            emptyText: 'Aucun projet rattaché à ce portefeuille.',
            rows,
            columns: [
              { key: 'code', label: 'Code', render: (r) => r.project.code },
              { key: 'name', label: 'Projet', render: (r) => h('a', { href: `#/projets/${r.project.id}` }, r.project.name) },
              { key: 'status', label: 'Statut', render: (r) => labelOf(STATUSES, r.project.status) },
              { key: 'program', label: 'Programme', render: (r) => r.program?.name ?? '—' },
              { key: 'direction', label: 'Direction', render: (r) => r.direction?.name ?? '—' },
              { key: 'progress', label: 'Avancement', render: (r) => `${r.project.progress ?? 0} %` },
              {
                key: 'actions',
                label: 'Action',
                render: (r) =>
                  canManage
                    ? button({
                        label: 'Détacher',
                        variant: 'ghost',
                        attrs: { 'aria-label': `Détacher ${r.project.name}`, 'data-action': 'unlink' },
                        onClick: async () => {
                          try {
                            await service.unlink(r.project.id);
                            notify('success', 'Projet détaché.');
                            await refresh();
                          } catch (e) {
                            notify('error', toUserMessage(e));
                          }
                        },
                      })
                    : '—',
              },
            ],
          }),
        );
      } catch (error) {
        replace(body, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['portfolio', 'projects', 'risks', 'decisions', 'tasks'].includes(domain)) refresh();
    });
    refresh();
    return root;
  };
}
