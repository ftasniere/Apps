import { h } from '../../core/dom.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { card } from '../components/card.js';
import { table } from '../components/table.js';
import { STATUSES, formatMoney } from '../../modules/projects/project-model.js';
import { dataError, formatDate, loadingBlock } from './page-helpers.js';

/** Tableau de bord du portefeuille de projets : les 10 indicateurs et la répartition par statut. */
export function createProjectDashboardPage({ service, router, onDataChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());

    async function refresh() {
      try {
        const [k, late] = await Promise.all([
          service.kpis(),
          service.list({ late: true }, { size: 5, sort: { key: 'plannedEnd', direction: 'asc' } }),
        ]);
        const currencies = Object.keys(k.budget);
        const money = (key, currency) => formatMoney({ amountMinor: k.budget[currency][key], currency });
        const sumLine = (key) => (currencies.length ? currencies.map((c) => money(key, c)).join(' · ') : '—');
        const overrun = currencies.some((c) => k.budget[c].variance < 0);
        host.replaceChildren(
          kpiGrid(
            [
              kpiCard({
                id: 'total',
                label: 'Nombre de projets',
                value: k.total,
                hint: k.archived ? `+ ${k.archived} archivé(s)` : undefined,
              }),
              kpiCard({ id: 'late', label: 'Projets en retard', value: k.late, tone: k.late ? 'danger' : 'success' }),
              kpiCard({ id: 'at-risk', label: 'Projets à risque', value: k.atRisk, tone: k.atRisk ? 'warning' : 'success' }),
              kpiCard({ id: 'committed', label: 'Budget engagé', value: sumLine('committed') }),
              kpiCard({ id: 'spent', label: 'Budget consommé', value: sumLine('spent') }),
              kpiCard({
                id: 'variance',
                label: 'Écart budget (prévu − engagé)',
                value: sumLine('variance'),
                tone: overrun ? 'danger' : 'neutral',
                hint: overrun ? 'Dépassement' : undefined,
              }),
              kpiCard({
                id: 'progress',
                label: 'Avancement moyen',
                value: k.averageProgress === null ? '—' : `${k.averageProgress} %`,
                hint: 'Projets non clos',
              }),
              kpiCard({
                id: 'critical-risks',
                label: 'Risques critiques',
                value: k.criticalRisks,
                tone: k.criticalRisks ? 'danger' : 'neutral',
              }),
              kpiCard({
                id: 'pending-decisions',
                label: 'Décisions en attente',
                value: k.pendingDecisions,
                tone: k.pendingDecisions ? 'warning' : 'neutral',
              }),
            ],
            'Indicateurs du portefeuille',
          ),
          card({
            title: 'Projets par statut',
            children: [
              table({
                caption: 'Répartition des projets par statut',
                columns: [
                  { key: 'label', label: 'Statut' },
                  { key: 'count', label: 'Projets' },
                ],
                rows: STATUSES.map((s) => ({ label: s.label, count: k.byStatus[s.code] })),
              }),
            ],
          }),
          card({
            title: 'Projets en retard',
            children: [
              late.items.length
                ? table({
                    caption: 'Projets dont l’échéance est dépassée',
                    columns: [
                      { key: 'code', label: 'Code' },
                      { key: 'name', label: 'Nom', render: (p) => h('a', { href: `#/projets/${p.id}` }, p.name) },
                      { key: 'plannedEnd', label: 'Échéance', render: (p) => formatDate(p.plannedEnd) },
                      { key: 'manager', label: 'Chef de projet', render: (p) => late.resources[p.managerId] ?? '—' },
                    ],
                    rows: late.items,
                  })
                : h('p', {}, 'Aucun projet en retard.'),
            ],
          }),
        );
      } catch (error) {
        host.replaceChildren(dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    const root = h(
      'div',
      { class: 'stack' },
      h(
        'div',
        { class: 'page-header' },
        h('h1', {}, 'Tableau de bord des projets'),
        h('a', { class: 'btn btn--secondary', href: '#/projets' }, 'Voir la liste'),
      ),
      host,
    );
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['projects', 'risks', 'decisions'].includes(domain)) refresh();
    });
    refresh();
    return root;
  };
}
