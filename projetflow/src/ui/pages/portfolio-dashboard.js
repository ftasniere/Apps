import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { card } from '../components/card.js';
import { field, governanceForm, selectField } from '../components/governance-fields.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { barChart, budgetChart } from '../components/portfolio-chart.js';
import { priorizationMatrix } from '../components/priorization-matrix.js';
import { criteriaForm } from '../components/report-builder.js';
import { table } from '../components/table.js';
import { DIMENSIONS } from '../../modules/portfolio/portfolio-filters.js';
import { CRITERIA } from '../../modules/portfolio/priorization-service.js';
import { STATUSES, formatMoney } from '../../modules/projects/project-model.js';
import { dataError, formatDateTime, loadingBlock } from './page-helpers.js';

export const PORTFOLIO_LINKS = Object.freeze([
  ['/portefeuille', 'Tableau de bord'],
  ['/portefeuille/liste', 'Portefeuilles'],
  ['/portefeuille/priorisation', 'Priorisation'],
  ['/portefeuille/cartographie', 'Cartographie'],
  ['/rapports', 'Rapports'],
  ['/rapports/exports', 'Centre d’export'],
]);

/** Navigation entre les écrans du portefeuille et des rapports. */
export const portfolioNav = (current) =>
  h(
    'nav',
    { class: 'toolbar', 'aria-label': 'Écrans du portefeuille' },
    ...PORTFOLIO_LINKS.map(([path, label]) =>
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

const money = (n, currency) => formatMoney({ amountMinor: n, currency });
const pct = (n) => (n === null || n === undefined ? '—' : `${n} %`);
const sumLine = (budget, key) => {
  const list = Object.keys(budget);
  return list.length ? list.map((c) => money(budget[c][key], c)).join(' · ') : '—';
};

/** Cadre commun des pages du portefeuille : titre, navigation, filtres, vues enregistrées ; `paint(data)` remplit le corps. */
function createPortfolioPage({ title, path, service, auth, notifier, router, onDataChanged, paint, kind = 'portfolio' }) {
  return function render() {
    const state = { criteria: {} };
    const filtersHost = h('div', {});
    const body = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, title), portfolioNav(path), filtersHost, body);
    const notify = (level, message) => notifier.notify({ level, message });

    async function refresh() {
      try {
        const [lists, views] = await Promise.all([service.lists(), service.listViews(kind)]);
        replace(
          filtersHost,
          criteriaForm({
            lists,
            criteria: state.criteria,
            views,
            canSave: auth.can('portfolio.manage'),
            onApply: (criteria) => ((state.criteria = criteria), refresh()),
            onPickView: (view) => ((state.criteria = view.criteria), refresh()),
            onSaveView: async ({ name, shared }, criteria) => {
              await service.saveView({ name, kind, criteria, shared });
              notify('success', 'Filtre enregistré.');
              await refresh();
            },
          }),
        );
        await paint({ body, state, lists, notify, refresh });
      } catch (error) {
        replace(body, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['portfolio', 'projects', 'risks', 'decisions', 'tasks', 'settings'].includes(domain)) refresh();
    });
    refresh();
    return root;
  };
}

/** Tableau de bord exécutif : indicateurs consolidés, graphiques, regroupements, charge, comparaison de périodes. */
export function createPortfolioDashboardPage({ service, auth, notifier, router, onDataChanged, overviewPanel }) {
  let dimension = 'direction';
  let compareId = '';
  return createPortfolioPage({
    title: 'Portefeuille : tableau de bord exécutif',
    path: '/portefeuille',
    service,
    auth,
    notifier,
    router,
    onDataChanged,
    async paint({ body, state, notify, refresh }) {
      const [{ kpis: k, rows, resourceNames }, groups, snapshots] = await Promise.all([
        service.overview(state.criteria),
        service.groups(state.criteria, dimension),
        service.listSnapshots(),
      ]);
      const budgetCurrencies = Object.keys(k.budget);
      const overrun = budgetCurrencies.some((c) => k.budget[c].variance < 0);
      const cards = [
        kpiCard({ id: 'total', label: 'Projets', value: k.total, hint: k.archived ? `+ ${k.archived} archivé(s)` : undefined }),
        kpiCard({ id: 'planned', label: 'Budget total (prévu)', value: sumLine(k.budget, 'planned') }),
        kpiCard({ id: 'committed', label: 'Budget engagé', value: sumLine(k.budget, 'committed') }),
        kpiCard({ id: 'spent', label: 'Budget consommé', value: sumLine(k.budget, 'spent') }),
        kpiCard({ id: 'remaining', label: 'Budget restant', value: sumLine(k.budget, 'remaining') }),
        kpiCard({
          id: 'variance',
          label: 'Écart budget (prévu − engagé)',
          value: sumLine(k.budget, 'variance'),
          tone: overrun ? 'danger' : 'neutral',
          hint: overrun ? 'Dépassement' : undefined,
        }),
        kpiCard({
          id: 'progress',
          label: 'Avancement moyen pondéré',
          value: pct(k.progress.weighted),
          hint: k.progress.basis
            ? `Pondération : ${{ budget: 'budget prévu', duration: 'durée prévue', equal: 'poids égaux' }[k.progress.basis]}`
            : undefined,
        }),
        kpiCard({ id: 'late', label: 'Projets en retard', value: k.late, tone: k.late ? 'danger' : 'success' }),
        kpiCard({ id: 'at-risk', label: 'Projets à risque', value: k.atRisk, tone: k.atRisk ? 'warning' : 'success' }),
        kpiCard({ id: 'critical-risks', label: 'Risques critiques', value: k.criticalRisks, tone: k.criticalRisks ? 'danger' : 'neutral' }),
        kpiCard({
          id: 'pending-decisions',
          label: 'Décisions en attente',
          value: k.pendingDecisions,
          tone: k.pendingDecisions ? 'warning' : 'neutral',
        }),
        kpiCard({
          id: 'milestones',
          label: 'Réalisation des jalons',
          value: pct(k.milestones.rate),
          hint: `${k.milestones.reached} atteint(s) sur ${k.milestones.due} échu(s)`,
        }),
        kpiCard({ id: 'value', label: 'Valeur stratégique cumulée', value: k.strategicValue }),
        kpiCard({
          id: 'overloaded',
          label: 'Ressources en surcharge',
          value: k.workload.filter((w) => w.overloaded).length,
          tone: k.workload.some((w) => w.overloaded) ? 'warning' : 'success',
        }),
      ];
      const statusSeries = STATUSES.filter((s) => k.byStatus[s.code]).map((s) => ({ label: s.label, value: k.byStatus[s.code] }));
      const dimLabel = DIMENSIONS.find((d) => d.code === dimension).label;
      const compareControls = h(
        'div',
        { class: 'stack' },
        h(
          'div',
          { class: 'toolbar' },
          h(
            'label',
            {},
            'Comparer la situation actuelle à : ',
            h(
              'select',
              { class: 'input', 'aria-label': 'Situation de référence', onChange: (e) => ((compareId = e.target.value), refresh()) },
              h('option', { value: '' }, '—'),
              ...snapshots.map((s) => h('option', { value: s.id, selected: s.id === compareId }, `${s.label} (${formatDateTime(s.at)})`)),
            ),
          ),
          auth.can('portfolio.manage')
            ? button({
                label: 'Figer la situation actuelle',
                attrs: { 'data-action': 'capture-snapshot' },
                onClick: () =>
                  governanceForm({
                    title: 'Figer la situation',
                    intro: 'La situation enregistre les indicateurs consolidés du périmètre filtré, pour les comparer plus tard.',
                    submitLabel: 'Figer',
                    fields: [field({ label: 'Nom de la situation', name: 'label', required: true, autocomplete: 'off' })],
                    onSubmit: async (v) => {
                      await service.captureSnapshot({ label: v.label, criteria: state.criteria });
                      notify('success', 'Situation figée.');
                      await refresh();
                    },
                  }),
              })
            : null,
        ),
      );
      let comparison = null;
      if (compareId) {
        try {
          const cmp = await service.compare(compareId, 'now');
          const fmt = (r, v) => (v === null ? '—' : r.money ? money(v, r.currency) : String(v));
          comparison = table({
            caption: `Évolution depuis « ${cmp.from.label} »`,
            rows: cmp.rows,
            columns: [
              { key: 'label', label: 'Indicateur' },
              { key: 'before', label: cmp.from.label, render: (r) => fmt(r, r.before) },
              { key: 'after', label: cmp.to.label, render: (r) => fmt(r, r.after) },
              {
                key: 'delta',
                label: 'Variation',
                render: (r) =>
                  r.delta === null
                    ? '—'
                    : `${r.trend === 'up' ? '▲' : r.trend === 'down' ? '▼' : '='} ${r.delta > 0 ? '+' : ''}${r.money ? money(r.delta, r.currency) : r.delta}`,
              },
            ],
          });
        } catch (e) {
          notify('error', toUserMessage(e));
        }
      }
      replace(
        body,
        h(
          'p',
          { class: 'field__hint', 'aria-live': 'polite' },
          `${rows.length} projet(s) dans le périmètre${rows.length === 0 ? ' : ajustez les filtres ou rattachez des projets à un portefeuille.' : '.'}`,
        ),
        kpiGrid(cards, 'Indicateurs consolidés du portefeuille'),
        overviewPanel?.(rows.map((r) => r.project.id)),
        h(
          'div',
          { class: 'chart-grid' },
          barChart({
            title: 'Projets par statut',
            description: statusSeries.map((s) => `${s.label} : ${s.value}`).join(' ; ') || 'Aucun projet.',
            series: statusSeries,
          }),
          budgetChart({ budget: k.budget, format: money }),
        ),
        card({
          title: `Vue par ${dimLabel.toLowerCase()}`,
          children: [
            h(
              'label',
              {},
              'Regrouper par : ',
              h(
                'select',
                { class: 'input', 'aria-label': 'Regrouper par', onChange: (e) => ((dimension = e.target.value), refresh()) },
                ...DIMENSIONS.map((d) => h('option', { value: d.code, selected: d.code === dimension }, d.label)),
              ),
            ),
            table({
              caption: `Projets par ${dimLabel.toLowerCase()}`,
              emptyText: 'Aucun projet.',
              rows: groups,
              columns: [
                { key: 'label', label: dimLabel },
                { key: 'count', label: 'Projets', render: (g) => g.rows.length },
                { key: 'budget', label: 'Budget prévu', render: (g) => sumLine(g.kpis.budget, 'planned') },
                { key: 'progress', label: 'Avancement pondéré', render: (g) => pct(g.kpis.progress.weighted) },
                { key: 'late', label: 'En retard', render: (g) => g.kpis.late },
                { key: 'risks', label: 'Risques critiques', render: (g) => g.kpis.criticalRisks },
              ],
            }),
          ],
        }),
        card({
          title: 'Charge des ressources',
          children: [
            table({
              caption: 'Charge des ressources (jours restants sur les tâches ouvertes)',
              emptyText: 'Aucune tâche affectée.',
              rows: k.workload.slice(0, 15),
              columns: [
                { key: 'resourceId', label: 'Personne', render: (w) => resourceNames.get(w.resourceId) ?? w.resourceId },
                { key: 'days', label: 'Jours restants' },
                { key: 'projects', label: 'Projets' },
                {
                  key: 'load',
                  label: 'Charge / capacité',
                  render: (w) => `${Math.round(w.load * 100)} % de ${w.capacity} j ${w.overloaded ? '(surcharge)' : ''}`,
                },
              ],
            }),
          ],
        }),
        card({
          title: 'Comparaison entre périodes',
          children: [
            compareControls,
            comparison ??
              h(
                'p',
                { class: 'empty' },
                snapshots.length ? 'Choisissez une situation de référence.' : 'Aucune situation figée pour l’instant.',
              ),
          ],
        }),
      );
    },
  });
}

/** Matrice de priorisation : classement pondéré, bulles clavier, poids et scores modifiables par un Gestionnaire. */
export function createPrioritizationPage({ service, auth, notifier, router, onDataChanged }) {
  return createPortfolioPage({
    title: 'Matrice de priorisation',
    path: '/portefeuille/priorisation',
    service,
    auth,
    notifier,
    router,
    onDataChanged,
    async paint({ body, state, notify, refresh }) {
      const [ranking, weights] = await Promise.all([service.ranking(state.criteria), service.getScoring()]);
      const canManage = auth.can('portfolio.manage');
      const weightsForm = h(
        'form',
        {
          class: 'stack',
          'aria-label': 'Poids des critères',
          onSubmit: async (e) => {
            e.preventDefault();
            const next = Object.fromEntries(CRITERIA.map((c) => [c.code, Number(e.target.elements[c.code].value)]));
            try {
              await service.saveScoring(next);
              notify('success', 'Poids enregistrés.');
              await refresh();
            } catch (error) {
              notify('error', toUserMessage(error));
            }
          },
        },
        h(
          'div',
          { class: 'field-row' },
          ...CRITERIA.map((c) => field({ label: `${c.label} (%)`, name: c.code, type: 'number', value: String(weights[c.code]) })),
        ),
        canManage
          ? button({ label: 'Enregistrer les poids', type: 'submit', attrs: { 'data-action': 'save-weights' } })
          : h('p', { class: 'field__hint' }, 'Poids modifiables par un Gestionnaire ou un Administrateur.'),
      );
      replace(
        body,
        priorizationMatrix({ ranking, onOpen: (id) => router.navigate(`/projets/${id}`) }),
        card({ title: 'Poids des critères (total 100)', children: [weightsForm] }),
        canManage && ranking.length
          ? card({
              title: 'Scores saisis',
              children: [
                table({
                  caption: 'Modifier les scores d’un projet',
                  rows: ranking,
                  columns: [
                    { key: 'name', label: 'Projet' },
                    {
                      key: 'edit',
                      label: 'Action',
                      render: (r) =>
                        button({
                          label: 'Modifier les scores',
                          attrs: { 'aria-label': `Modifier les scores de ${r.name}`, 'data-action': 'edit-scores' },
                          onClick: () =>
                            governanceForm({
                              title: `Scores de « ${r.name} »`,
                              intro: 'Échelle de 1 (faible) à 5 (fort). Le risque et le budget sont calculés.',
                              submitLabel: 'Enregistrer',
                              fields: ['value', 'complexity', 'urgency'].map((key) =>
                                selectField({
                                  label: CRITERIA.find((c) => c.code === key).label,
                                  name: key,
                                  value: r.missing.includes(key) ? '' : r.criteria[key],
                                  empty: '—',
                                  options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })),
                                }),
                              ),
                              onSubmit: async (v) => {
                                await service.setScores(
                                  r.projectId,
                                  Object.fromEntries(
                                    ['value', 'complexity', 'urgency'].filter((k) => v[k] !== '').map((k) => [k, Number(v[k])]),
                                  ),
                                );
                                notify('success', 'Scores enregistrés.');
                                await refresh();
                              },
                            }),
                        }),
                    },
                  ],
                }),
              ],
            })
          : null,
      );
    },
  });
}

/** Cartographie : projets regroupés par direction, programme, portefeuille, année, statut, responsable ou risque. */
export function createMappingPage({ service, auth, notifier, router, onDataChanged }) {
  let dimension = 'direction';
  return createPortfolioPage({
    title: 'Cartographie des projets',
    path: '/portefeuille/cartographie',
    service,
    auth,
    notifier,
    router,
    onDataChanged,
    async paint({ body, state, refresh }) {
      const groups = await service.groups(state.criteria, dimension);
      replace(
        body,
        h(
          'label',
          {},
          'Regrouper par : ',
          h(
            'select',
            { class: 'input', 'aria-label': 'Regrouper par', onChange: (e) => ((dimension = e.target.value), refresh()) },
            ...DIMENSIONS.map((d) => h('option', { value: d.code, selected: d.code === dimension }, d.label)),
          ),
        ),
        groups.length
          ? h(
              'div',
              { class: 'map-grid', role: 'list', 'aria-label': 'Groupes de projets' },
              ...groups.map((g) =>
                h(
                  'section',
                  { class: 'card map-group', role: 'listitem', 'aria-label': `${g.label} : ${g.rows.length} projet(s)` },
                  h(
                    'div',
                    { class: 'card__body stack' },
                    h('h2', { class: 'card__title' }, `${g.label} `, badge({ label: `${g.rows.length}`, tone: 'info' })),
                    h(
                      'p',
                      { class: 'field__hint' },
                      `Budget prévu : ${Object.keys(g.kpis.budget).length ? sumLine(g.kpis.budget, 'planned') : '—'} — avancement pondéré : ${pct(g.kpis.progress.weighted)}`,
                    ),
                    h(
                      'ul',
                      { class: 'stack' },
                      ...g.rows.map((r) =>
                        h(
                          'li',
                          {},
                          h('a', { href: `#/projets/${r.project.id}` }, r.project.name),
                          ' ',
                          badge({ label: STATUSES.find((s) => s.code === r.project.status)?.label ?? r.project.status }),
                          r.riskLevel !== 'none'
                            ? [
                                ' ',
                                badge({
                                  label: `Risque : ${r.riskLevel}`,
                                  tone: ['high', 'critical'].includes(r.riskLevel) ? 'danger' : 'neutral',
                                }),
                              ]
                            : null,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            )
          : h('p', { class: 'empty' }, 'Aucun projet dans ce périmètre.'),
      );
    },
  });
}
