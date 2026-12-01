import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { evaluateCondition } from '../../modules/settings/conditions.js';
import { displayValue } from '../../modules/settings/custom-field-rules.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { table } from '../components/table.js';
import { tabs } from '../components/tabs.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { healthBadge, priorityBadge, statusBadge } from '../components/project-badges.js';
import { formatMoney, isClosed, labelOf, PHASES, STATUSES, VISIBILITIES } from '../../modules/projects/project-model.js';
import { isLate } from '../../modules/projects/project-filters.js';
import { confirmDialog, dataError, formatDate, formatDateTime, loadingBlock, todayOf } from './page-helpers.js';

/** Onglets de la fiche : l'identifiant sert aussi de segment d'URL (/projets/:id/:onglet). */
export const TABS = Object.freeze([
  ['synthese', 'Synthèse'],
  ['cadrage', 'Cadrage'],
  ['planning', 'Planning'],
  ['taches', 'Tâches'],
  ['budget', 'Budget'],
  ['risques', 'Risques'],
  ['equipe', 'Équipe'],
  ['documents', 'Documents'],
  ['decisions', 'Décisions'],
  ['historique', 'Historique'],
]);

const list = (items, empty = 'Non renseigné.') =>
  items?.length ? h('ul', {}, ...items.map((i) => h('li', {}, i))) : h('p', { class: 'empty' }, empty);
const section = (title, ...content) => h('section', { class: 'stack' }, h('h2', {}, title), ...content);
const pending = (module) =>
  h('p', { class: 'empty' }, `Aucun élément. Le module « ${module} » sera disponible dans une prochaine version.`);

/** Fiche projet à onglets. */
export function createProjectDetailPage({
  service,
  auth,
  notifier,
  router,
  onDataChanged,
  documentsTab,
  communicationTab,
  weatherTab,
  methodologyTab,
  overviewPanel,
  now = Date.now,
}) {
  return function render(ctx) {
    const { id } = ctx.params;
    const today = todayOf(now);
    const host = h('div', { class: 'stack' }, loadingBlock());

    async function load() {
      try {
        const project = await service.get(id);
        const [resources, definitions, valueLists, related, history, lifecycle] = await Promise.all([
          service.listResources(),
          service.listCustomFields(),
          service.listValueLists(),
          service.related(id),
          auth.can('audit.read') ? service.history(id) : Promise.resolve(null),
          service.lifecycleOf(id),
        ]);
        const names = new Map(resources.map((r) => [r.id, r.displayName]));
        replace(host, build(project, { names, definitions, valueLists, related, history, lifecycle }));
      } catch (error) {
        host.replaceChildren(
          error.code === 'E_NOT_FOUND'
            ? alert({ level: 'error', message: 'Ce projet est introuvable ou vous n’y avez pas accès.' })
            : dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }),
          h('a', { href: '#/projets' }, '← Retour à la liste'),
        );
      }
    }

    const run = (task, success) => async () => {
      try {
        await task();
        if (success) notifier.notify({ level: 'success', message: success });
      } catch (error) {
        notifier.notify({ level: 'error', message: toUserMessage(error) });
      }
    };

    /** Cycle de vie : étape courante, transitions possibles (motif, approbation par rôle). */
    function lifecycleBlock(project, lc) {
      const pending = (to) => lc.approvals.find((a) => a.to === to && a.state === 'pending');
      const granted = (to) => lc.approvals.find((a) => a.to === to && a.state === 'approved');
      const go = (o) =>
        confirmDialog({
          title: `Passer à « ${o.label} »`,
          message: `Statut actuel : ${lc.statusLabel}.`,
          confirmLabel: 'Changer le statut',
          reasonLabel: o.requiresReason ? 'Motif (obligatoire)' : 'Motif (facultatif)',
          onConfirm: async (reason) => {
            await service.changeStatus(id, o.to, { reason });
            notifier.notify({ level: 'success', message: `Statut changé : ${o.label}.` });
            await load();
          },
        });
      const ask = (o) =>
        confirmDialog({
          title: `Demander l’approbation : « ${o.label} »`,
          message: `Cette transition exige l’approbation de : ${o.approvalRoles.map((r) => (r === 'admin' ? 'Administrateur' : 'Gestionnaire')).join(', ')}.`,
          confirmLabel: 'Demander l’approbation',
          reasonLabel: 'Justification (facultatif)',
          onConfirm: async (reason) => {
            await service.requestApproval(id, o.to, { reason });
            notifier.notify({ level: 'success', message: 'Demande d’approbation envoyée.' });
            await load();
          },
        });
      const canEdit = auth.can('projects.update', project);
      return h(
        'section',
        { class: 'card', 'aria-label': 'Cycle de vie', 'data-role': 'lifecycle' },
        h(
          'div',
          { class: 'card__body stack' },
          h('h2', { class: 'card__title' }, 'Cycle de vie'),
          h('p', {}, `Étape : ${lc.stage?.label ?? '—'} — statut : ${lc.statusLabel}.`),
          lc.options.length
            ? h(
                'ul',
                { class: 'stack', 'aria-label': 'Transitions possibles' },
                ...lc.options.map((o) =>
                  h(
                    'li',
                    { 'data-transition': o.to },
                    h('strong', {}, o.label),
                    ' ',
                    !o.allowed
                      ? h('span', { class: 'field__hint' }, '(non autorisé pour votre profil)')
                      : o.approvalRoles && !granted(o.to)
                        ? pending(o.to)
                          ? h('span', { class: 'badge badge--warning' }, 'Approbation en attente')
                          : canEdit
                            ? button({
                                label: 'Demander l’approbation',
                                onClick: () => ask(o),
                                attrs: { 'data-action': 'request-approval' },
                              })
                            : null
                        : canEdit
                          ? button({
                              label: o.approvalRoles ? 'Passer (approuvé)' : 'Passer à ce statut',
                              variant: 'primary',
                              onClick: () => go(o),
                              attrs: { 'data-action': 'change-status' },
                            })
                          : null,
                  ),
                ),
              )
            : h('p', { class: 'empty' }, 'Aucune transition possible depuis ce statut.'),
        ),
      );
    }

    function build(project, { names, definitions, valueLists, related, history, lifecycle }) {
      const displayCtx = { valueLists, resourceNames: names, formatDate };
      const name = (rid) => names.get(rid) ?? '—';
      const money = (key) => formatMoney(project.budget?.[key]);
      const archived = project.status === 'archived';
      const late = isLate(project, today);
      const planned = project.budget?.planned?.amountMinor;
      const committed = project.budget?.committed?.amountMinor;
      const spent = project.budget?.spent?.amountMinor;
      const currency = project.budget?.planned?.currency;
      const variance = planned !== undefined && committed !== undefined ? { amountMinor: planned - committed, currency } : undefined;

      const actions = h(
        'div',
        { class: 'toolbar' },
        auth.can('projects.update', project) && !archived
          ? h('a', { class: 'btn btn--primary', href: `#/projets/${id}/modifier`, 'data-action': 'edit' }, 'Modifier')
          : null,
        auth.can('projects.create')
          ? button({
              label: 'Dupliquer',
              onClick: run(async () => {
                const { project: copy } = await service.duplicate(id);
                router.navigate(`/projets/${copy.id}`);
              }, 'Projet dupliqué : complétez la copie.'),
              attrs: { 'data-action': 'duplicate' },
            })
          : null,
        auth.can('projects.archive', project) && isClosed(project.status) && !archived
          ? button({
              label: 'Archiver',
              onClick: () =>
                confirmDialog({
                  title: 'Archiver le projet',
                  message: `« ${project.name} » deviendra non modifiable et disparaîtra de la liste par défaut.`,
                  confirmLabel: 'Archiver',
                  onConfirm: async () => {
                    await service.archive(id);
                    notifier.notify({ level: 'success', message: 'Projet archivé.' });
                    await load();
                  },
                }),
              attrs: { 'data-action': 'archive' },
            })
          : null,
        auth.can('projects.delete', project)
          ? button({
              label: 'Supprimer',
              variant: 'danger',
              onClick: () =>
                confirmDialog({
                  title: 'Supprimer le projet',
                  message: `Suppression logique de « ${project.name} » : il disparaît des listes, l’historique est conservé.`,
                  confirmLabel: 'Supprimer',
                  danger: true,
                  reasonLabel: 'Motif (facultatif)',
                  onConfirm: async (reason) => {
                    await service.remove(id, { reason });
                    notifier.notify({ level: 'success', message: 'Projet supprimé.' });
                    router.navigate('/projets');
                  },
                }),
              attrs: { 'data-action': 'delete' },
            })
          : null,
      );

      const synthese = h(
        'div',
        { class: 'stack' },
        kpiGrid(
          [
            kpiCard({ id: 'status', label: 'Statut', value: labelOf(STATUSES, project.status) }),
            kpiCard({ id: 'progress', label: 'Avancement', value: `${project.progress ?? 0} %` }),
            kpiCard({
              id: 'due',
              label: 'Échéance prévue',
              value: formatDate(project.plannedEnd),
              tone: late ? 'danger' : 'neutral',
              hint: late ? 'En retard' : undefined,
            }),
            kpiCard({ id: 'planned', label: 'Budget prévu', value: money('planned') }),
            kpiCard({ id: 'committed', label: 'Budget engagé', value: money('committed') }),
            kpiCard({ id: 'spent', label: 'Budget consommé', value: money('spent') }),
            kpiCard({
              id: 'variance',
              label: 'Écart budget',
              value: formatMoney(variance),
              tone: variance?.amountMinor < 0 ? 'danger' : 'neutral',
            }),
          ],
          'Indicateurs du projet',
        ),
        h('progress', { max: 100, value: project.progress ?? 0, 'aria-label': 'Avancement du projet' }, `${project.progress ?? 0} %`),
        h(
          'dl',
          { class: 'facts' },
          h('dt', {}, 'Phase'),
          h('dd', {}, project.phase ? labelOf(PHASES, project.phase) : '—'),
          h('dt', {}, 'Visibilité'),
          h('dd', {}, labelOf(VISIBILITIES, project.visibility ?? 'all')),
          h('dt', {}, 'Chef de projet'),
          h('dd', {}, name(project.managerId)),
          h('dt', {}, 'Sponsor'),
          h('dd', {}, project.sponsorId ? name(project.sponsorId) : '—'),
          ...definitions
            .filter((d) => d.active !== false || project.custom?.[d.key] !== undefined)
            .filter((d) => evaluateCondition(d.visibleWhen, { ...project, ...project.custom }) || project.custom?.[d.key] !== undefined)
            .flatMap((d) => [h('dt', {}, d.label), h('dd', {}, displayValue(d, project.custom?.[d.key], displayCtx))]),
        ),
        project.description ? h('p', {}, project.description) : null,
        h(
          'p',
          { class: 'field__hint' },
          `Éléments liés : ${related.tasks.length} tâche(s), ${related.risks.length} risque(s), ${related.decisions.length} décision(s), ${related.documents.length} document(s).`,
        ),
        overviewPanel?.(id),
      );

      const cadrage = h(
        'div',
        { class: 'stack' },
        section('Objectifs', list(project.objectives)),
        section('Bénéfices attendus', list(project.benefits)),
        section('Périmètre', project.scope ? h('p', {}, project.scope) : h('p', { class: 'empty' }, 'Non renseigné.')),
        section('Exclusions', list(project.exclusions)),
        section(
          'Livrables',
          project.deliverables?.length
            ? table({
                caption: 'Livrables',
                columns: [
                  { key: 'name', label: 'Livrable' },
                  { key: 'dueDate', label: 'Échéance', render: (d) => formatDate(d.dueDate) },
                ],
                rows: project.deliverables,
              })
            : h('p', { class: 'empty' }, 'Non renseigné.'),
        ),
        section('Critères d’acceptation', list(project.acceptanceCriteria?.map((c) => c.text))),
      );

      const planningLinks = () =>
        h(
          'p',
          { class: 'toolbar', 'data-role': 'planning-links' },
          ...[
            ['gantt', 'Gantt'],
            ['kanban', 'Kanban'],
            ['pert', 'PERT'],
            ['calendrier', 'Calendrier'],
            ['tableau', 'Tableau des tâches'],
            ['baseline', 'Baseline'],
          ].map(([slug, label]) =>
            h(
              'a',
              { class: slug === 'gantt' ? 'btn btn--primary' : 'btn btn--secondary', href: `#/projets/${id}/planning/${slug}` },
              label,
            ),
          ),
        );
      const planning = h(
        'div',
        { class: 'stack' },
        planningLinks(),
        table({
          caption: 'Dates du projet',
          columns: [
            { key: 'kind', label: '' },
            { key: 'start', label: 'Début' },
            { key: 'end', label: 'Fin' },
          ],
          rows: [
            { kind: 'Prévu', start: formatDate(project.plannedStart), end: formatDate(project.plannedEnd) },
            { kind: 'Réel', start: formatDate(project.actualStart), end: formatDate(project.actualEnd) },
          ],
        }),
        section(
          'Jalons',
          related.milestones.length
            ? table({
                caption: 'Jalons',
                columns: [
                  { key: 'name', label: 'Jalon' },
                  { key: 'date', label: 'Date', render: (m) => formatDate(m.date) },
                ],
                rows: related.milestones,
              })
            : pending('Planning'),
        ),
      );

      const budget = h(
        'div',
        { class: 'stack' },
        table({
          caption: 'Budget du projet',
          columns: [
            { key: 'label', label: 'Poste' },
            { key: 'amount', label: 'Montant' },
          ],
          rows: [
            { label: 'Prévu', amount: money('planned') },
            { label: 'Engagé', amount: money('committed') },
            { label: 'Consommé', amount: money('spent') },
            { label: 'Écart (prévu − engagé)', amount: formatMoney(variance) },
            {
              label: 'Reste à consommer (engagé − consommé)',
              amount: committed !== undefined && spent !== undefined ? formatMoney({ amountMinor: committed - spent, currency }) : '—',
            },
          ],
        }),
      );

      const related_ = (rows, columns, module, empty) =>
        rows.length ? table({ caption: module, columns, rows }) : empty ? h('p', { class: 'empty' }, empty) : pending(module);
      const governanceLinks = (links) =>
        h(
          'p',
          { class: 'toolbar', 'data-role': 'governance-links' },
          ...links.map(([slug, label]) => h('a', { class: 'btn btn--secondary', href: `#/projets/${id}/gouvernance/${slug}` }, label)),
        );
      const equipe = h(
        'div',
        { class: 'stack' },
        h(
          'dl',
          { class: 'facts' },
          h('dt', {}, 'Chef de projet'),
          h('dd', {}, name(project.managerId)),
          h('dt', {}, 'Sponsor'),
          h('dd', {}, project.sponsorId ? name(project.sponsorId) : '—'),
        ),
        section(
          'Membres',
          project.team?.length
            ? table({
                caption: 'Équipe projet',
                columns: [
                  { key: 'resourceId', label: 'Nom', render: (m) => name(m.resourceId) },
                  { key: 'role', label: 'Rôle', render: (m) => m.role || '—' },
                ],
                rows: project.team,
              })
            : h('p', { class: 'empty' }, 'Aucun membre.'),
        ),
      );

      const historique = history
        ? history.length
          ? table({
              caption: 'Historique des modifications',
              columns: [
                { key: 'at', label: 'Date', render: (e) => formatDateTime(e.at) },
                { key: 'action', label: 'Action', render: (e) => ACTION_LABELS[e.action] ?? e.action },
                { key: 'actorId', label: 'Auteur', render: (e) => e.actorId ?? '—' },
                { key: 'changes', label: 'Détail', render: (e) => (e.newValue ? Object.keys(e.newValue).join(', ') : (e.reason ?? '')) },
              ],
              rows: history,
            })
          : h('p', { class: 'empty' }, 'Aucune modification journalisée.')
        : alert({ level: 'info', message: 'L’historique est réservé aux gestionnaires et aux administrateurs.' });

      return [
        h('p', {}, h('a', { href: '#/projets' }, '← Retour à la liste')),
        h(
          'div',
          { class: 'page-header' },
          h(
            'div',
            {},
            h('h1', {}, project.name),
            h(
              'p',
              { class: 'project-card__code' },
              project.code,
              ' ',
              statusBadge(project.status),
              ' ',
              priorityBadge(project.priority),
              project.health ? [' ', healthBadge(project.health)] : null,
            ),
          ),
        ),
        archived ? alert({ level: 'info', message: 'Ce projet est archivé : il n’est plus modifiable.' }) : null,
        related.unavailable?.length
          ? alert({
              level: 'warning',
              title: 'Données indisponibles',
              message: `Certaines données liées sont illisibles pour le moment (${related.unavailable.join(', ')}) : elles ne sont pas affichées. Réessayez après la fin de la synchronisation OneDrive.`,
            })
          : null,
        actions,
        lifecycle && !archived ? lifecycleBlock(project, lifecycle) : null,
        tabs({
          label: 'Fiche projet',
          selected: TABS.some(([slug]) => slug === ctx.params.onglet) ? ctx.params.onglet : 'synthese',
          items: [
            { id: 'synthese', label: 'Synthèse', content: synthese },
            { id: 'cadrage', label: 'Cadrage', content: cadrage },
            { id: 'planning', label: 'Planning', content: planning },
            {
              id: 'taches',
              label: 'Tâches',
              content: h(
                'div',
                { class: 'stack' },
                planningLinks(),
                related_(
                  related.tasks,
                  [
                    { key: 'name', label: 'Tâche' },
                    { key: 'status', label: 'Statut', render: (t) => t.status ?? '—' },
                  ],
                  'Tâches',
                ),
              ),
            },
            { id: 'budget', label: 'Budget', content: budget },
            {
              id: 'risques',
              label: 'Risques',
              content: h(
                'div',
                { class: 'stack' },
                governanceLinks([
                  ['risques', 'Registre des risques'],
                  ['matrice', 'Matrice'],
                  ['actions', 'Plan d’actions'],
                ]),
                related_(
                  related.risks,
                  [
                    { key: 'title', label: 'Risque', render: (r) => r.title ?? r.name ?? r.id },
                    { key: 'criticality', label: 'Criticité', render: (r) => r.criticality ?? '—' },
                  ],
                  'Risques',
                  'Aucun risque enregistré.',
                ),
              ),
            },
            { id: 'equipe', label: 'Équipe', content: equipe },
            {
              id: 'documents',
              label: 'Documents',
              content:
                documentsTab?.(id) ??
                related_(
                  related.documents,
                  [
                    { key: 'title', label: 'Document', render: (d) => d.title ?? d.name ?? d.id },
                    { key: 'status', label: 'Statut', render: (d) => d.status ?? '—' },
                  ],
                  'Documents',
                ),
            },
            ...((tab) => (tab ? [{ id: 'communication', label: 'Communication', content: tab }] : []))(communicationTab?.(id)),
            ...((tab) => (tab ? [{ id: 'meteo', label: 'Météo', content: tab }] : []))(weatherTab?.(id)),
            ...((tab) => (tab ? [{ id: 'methodes', label: 'Méthodes', content: tab }] : []))(methodologyTab?.(id)),
            {
              id: 'decisions',
              label: 'Décisions',
              content: h(
                'div',
                { class: 'stack' },
                governanceLinks([
                  ['decisions', 'Registre des décisions'],
                  ['changements', 'Demandes de changement'],
                  ['comite', 'Comités de pilotage'],
                  ['historique', 'Historique de gouvernance'],
                ]),
                related_(
                  related.decisions,
                  [
                    { key: 'subject', label: 'Sujet', render: (d) => d.subject ?? d.title ?? d.id },
                    { key: 'status', label: 'Statut', render: (d) => d.status ?? '—' },
                  ],
                  'Décisions',
                  'Aucune décision enregistrée.',
                ),
              ),
            },
            { id: 'historique', label: 'Historique', content: historique },
          ],
        }),
      ];
    }

    const root = h('div', { class: 'stack' }, host);
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['projects', 'resources', 'settings'].includes(domain)) load();
    });
    load();
    return root;
  };
}

const ACTION_LABELS = {
  'project.create': 'Création',
  'project.update': 'Modification',
  'project.duplicate': 'Duplication',
  'project.archive': 'Archivage',
  'project.delete': 'Suppression',
  'project.export': 'Export',
};
