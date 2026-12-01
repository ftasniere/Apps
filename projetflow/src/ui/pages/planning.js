import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { table } from '../components/table.js';
import { createGanttChart } from '../components/gantt-chart.js';
import { createPertChart } from '../components/pert-chart.js';
import { createKanbanBoard } from '../components/kanban-board.js';
import { createCalendarView } from '../components/calendar-view.js';
import { openBaselineForm, openMilestoneForm, openPhaseForm, openTaskForm } from '../components/task-form-modal.js';
import { createCalendar, toDay } from '../../modules/planning/calendar.js';
import { SCALES } from '../../modules/planning/gantt-model.js';
import { buildBoard } from '../../modules/planning/kanban-service.js';
import { PRIORITIES, labelOf } from '../../modules/projects/project-model.js';
import { confirmDialog, dataError, formatDate, loadingBlock } from './page-helpers.js';

export const VIEWS = Object.freeze([
  ['gantt', 'Gantt'],
  ['kanban', 'Kanban'],
  ['pert', 'PERT'],
  ['calendrier', 'Calendrier'],
  ['tableau', 'Tableau'],
  ['baseline', 'Baseline'],
]);
const SEVERITY_LABEL = { error: 'Erreur', warning: 'Attention' };
const STATE_LABEL = { late: 'En retard', early: 'En avance', 'on-track': 'Conforme', added: 'Ajoutée', removed: 'Supprimée' };
const STATE_TONE = { late: 'danger', early: 'success', 'on-track': 'neutral', added: 'info', removed: 'warning' };

/**
 * Page de planification d'un projet : Gantt, Kanban, PERT, calendrier, tableau des tâches et baseline.
 * Toutes les modifications passent par `service` (droits, validation, recalcul du planning, journal).
 */
export function createPlanningPage({ service, notifier, router, onDataChanged, contextual = null }) {
  return function render(ctx) {
    const projectId = ctx.params.id;
    const view = VIEWS.some(([slug]) => slug === ctx.params.vue) ? ctx.params.vue : 'gantt';
    const state = { data: null, filters: {}, scale: 'week', zoom: 1, baselineId: undefined };
    const host = h('div', { class: 'stack' }, loadingBlock());
    let viewHost;

    const notify = (level, message) => notifier.notify({ level, message });
    /** Exécute une action du service puis recharge ; les erreurs deviennent des messages clairs. */
    const act = (task, success) => async () => {
      try {
        const result = await task();
        if (result?.wipExceeded) notify('warning', 'Limite WIP dépassée dans cette colonne.');
        notify(
          result?.status === 'queued' ? 'warning' : 'success',
          result?.status === 'queued' ? 'Modification en attente : elle sera écrite sur OneDrive dès que l’accès sera rétabli.' : success,
        );
      } catch (error) {
        notify('error', toUserMessage(error));
      }
      await reload();
    };
    const submit = (task, success) => async (input) => {
      const result = await task(input);
      notify(
        result?.status === 'queued' ? 'warning' : 'success',
        result?.status === 'queued' ? 'Modification en attente de synchronisation.' : success,
      );
      await reload();
    };

    async function reload() {
      try {
        state.data = await service.load(projectId);
        paint();
      } catch (error) {
        host.replaceChildren(
          error.code === 'E_NOT_FOUND'
            ? alert({ level: 'error', message: 'Ce projet est introuvable ou vous n’y avez pas accès.' })
            : dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }),
          h('a', { href: '#/projets' }, '← Retour à la liste'),
        );
      }
    }

    const matches = (t) =>
      (!state.filters.assigneeId || t.assigneeId === state.filters.assigneeId) &&
      (!state.filters.status || t.status === state.filters.status) &&
      (!state.filters.priority || t.priority === state.filters.priority) &&
      (!state.filters.phaseId || t.parentId === state.filters.phaseId || t.id === state.filters.phaseId);
    const editable = () => state.data.editable;

    function openItem(item) {
      if (!editable()) return;
      const data = state.data;
      if (data.milestones.some((m) => m.id === item.id))
        openMilestoneForm({
          milestone: item,
          data,
          onSubmit: submit((input) => service.updateMilestone(item.id, input), 'Jalon modifié.'),
        });
      else if (item.kind === 'phase') notify('info', 'Une phase suit ses tâches : modifiez ses tâches.');
      else openTaskForm({ task: item, data, onSubmit: submit((input) => service.updateTask(item.id, input), 'Tâche modifiée.') });
    }

    // ---- Vues ----------------------------------------------------------------------------------------------------
    function ganttView() {
      const data = state.data;
      const calendar = createCalendar({ holidays: data.holidays.map(toDay), weekdays: data.weekdays });
      const chart = createGanttChart({
        data,
        calendar,
        filters: state.filters,
        scale: state.scale,
        zoom: state.zoom,
        editable: editable(),
        onMove: (id, change, row) =>
          act(
            () =>
              row.type === 'milestone' ? service.moveMilestone(id, { date: change.date }) : service.moveTask(id, { start: change.start }),
            'Dates modifiées : les successeurs ont été replanifiés.',
          )(),
        onResize: (id, change) => act(() => service.resizeTask(id, change), 'Durée modifiée.')(),
        onSelect: (row) => openItem(row.item),
      });
      const scaleSelect = h(
        'select',
        {
          class: 'input',
          'aria-label': 'Échelle de temps',
          'data-role': 'scale',
          onChange: (e) => {
            state.scale = e.target.value;
            chart.update({ scale: state.scale });
          },
        },
        ...Object.entries(SCALES).map(([key, s]) => h('option', { value: key, selected: key === state.scale }, s.label)),
      );
      const zoom = (factor) => () => {
        state.zoom = Math.min(4, Math.max(0.5, Math.round(state.zoom * factor * 100) / 100));
        chart.update({ zoom: state.zoom });
        level.textContent = `×${state.zoom}`;
      };
      const level = h('span', { 'data-role': 'zoom-level', 'aria-live': 'polite' }, `×${state.zoom}`);
      return h(
        'div',
        { class: 'stack' },
        h(
          'div',
          { class: 'toolbar' },
          h('label', {}, 'Échelle ', scaleSelect),
          button({ label: 'Zoom −', onClick: zoom(0.5), attrs: { 'data-action': 'zoom-out' } }),
          level,
          button({ label: 'Zoom +', onClick: zoom(2), attrs: { 'data-action': 'zoom-in' } }),
        ),
        h(
          'p',
          { class: 'field__hint' },
          'Légende : barre pleine = avancement ; contour épais et mention « CP » = chemin critique ; losange = jalon. ',
          editable()
            ? 'Glissez une barre pour la déplacer, sa poignée pour changer la durée ; au clavier : flèches, Maj+flèches, Entrée, Échap.'
            : 'Lecture seule.',
        ),
        chart,
      );
    }

    function kanbanView() {
      const data = state.data;
      const board = buildBoard({ tasks: data.tasks, workflow: data.workflow, filters: state.filters });
      return createKanbanBoard({
        board,
        resources: data.resources,
        editable: editable(),
        today: data.today,
        onMove: (id, status) => act(() => service.moveCard(id, status), 'Tâche déplacée.')(),
        onOpen: openItem,
      });
    }

    function tableView() {
      const data = state.data;
      const names = new Map(data.resources.map((r) => [r.id, r.displayName]));
      const calc = (id) => data.analysis.items?.[id];
      const rows = [
        ...data.tasks.filter((t) => t.kind === 'phase' || matches(t)),
        ...data.milestones.map((m) => ({ ...m, isMilestone: true })),
      ].sort((a, b) => (a.start ?? a.date ?? '9').localeCompare(b.start ?? b.date ?? '9'));
      return table({
        caption: 'Tâches, phases et jalons',
        emptyText: 'Aucune tâche : créez la première.',
        rowAttrs: (t) => (t.kind === 'phase' ? {} : { 'data-entity': `${t.isMilestone ? 'milestone' : 'task'}:${t.id}` }),
        columns: [
          {
            key: 'name',
            label: 'Nom',
            render: (t) =>
              h(
                'span',
                { style: t.parentId ? 'padding-left:1rem' : null },
                t.kind === 'phase' ? h('strong', {}, t.name) : t.name,
                t.isMilestone ? ' ◆' : '',
              ),
          },
          { key: 'type', label: 'Type', render: (t) => (t.isMilestone ? 'Jalon' : t.kind === 'phase' ? 'Phase' : 'Tâche') },
          { key: 'assignee', label: 'Responsable', render: (t) => names.get(t.assigneeId ?? t.ownerId) ?? '—' },
          { key: 'start', label: 'Début', render: (t) => formatDate(t.start ?? t.date) },
          { key: 'end', label: 'Fin', render: (t) => formatDate(t.end ?? t.date) },
          { key: 'durationDays', label: 'Durée', render: (t) => (t.durationDays ? `${t.durationDays} j` : '—') },
          { key: 'progress', label: 'Avancement', render: (t) => (t.isMilestone ? '—' : `${t.progress ?? 0} %`) },
          { key: 'priority', label: 'Priorité', render: (t) => (t.priority ? labelOf(PRIORITIES, t.priority) : '—') },
          {
            key: 'float',
            label: 'Marge',
            render: (t) => (calc(t.id) ? `${calc(t.id).totalFloat} j${calc(t.id).critical ? ' (critique)' : ''}` : '—'),
          },
          {
            key: 'actions',
            label: 'Actions',
            render: (t) =>
              !editable() && !contextual
                ? '—'
                : h(
                    'div',
                    { class: 'row-actions' },
                    t.kind === 'phase' ? null : contextual?.(t.isMilestone ? 'milestone' : 'task', t.id, t.name, projectId),
                    !editable()
                      ? null
                      : [
                          t.kind === 'phase'
                            ? null
                            : button({
                                label: 'Modifier',
                                onClick: () => openItem(t),
                                attrs: { 'aria-label': `Modifier ${t.name}`, 'data-action': 'edit-task' },
                              }),
                          t.kind === 'phase' || t.isMilestone
                            ? null
                            : button({
                                label: 'Dupliquer',
                                onClick: act(() => service.duplicateTask(t.id), 'Tâche dupliquée.'),
                                attrs: { 'aria-label': `Dupliquer ${t.name}`, 'data-action': 'duplicate-task' },
                              }),
                          button({
                            label: 'Supprimer',
                            variant: 'danger',
                            onClick: () =>
                              confirmDialog({
                                title: `Supprimer « ${t.name} »`,
                                message:
                                  'Suppression logique : les dépendances qui pointaient vers cet élément sont retirées et le planning est recalculé.',
                                confirmLabel: 'Supprimer',
                                danger: true,
                                reasonLabel: 'Motif (facultatif)',
                                onConfirm: async (reason) => {
                                  await (t.isMilestone ? service.deleteMilestone(t.id, { reason }) : service.deleteTask(t.id, { reason }));
                                  notify('success', 'Élément supprimé.');
                                  await reload();
                                },
                              }),
                            attrs: { 'aria-label': `Supprimer ${t.name}`, 'data-action': 'delete-task' },
                          }),
                        ],
                  ),
          },
        ],
        rows,
      });
    }

    function calendarView() {
      const data = state.data;
      return createCalendarView({
        tasks: data.tasks.filter(matches),
        milestones: data.milestones,
        today: data.today,
        doneStatuses: new Set(data.workflow.filter((s) => s.category === 'done').map((s) => s.code)),
        onOpen: openItem,
      });
    }

    function pertView() {
      const data = state.data;
      if (!data.analysis.ok)
        return alert({ level: 'error', message: 'Le diagramme PERT est indisponible : le planning contient une dépendance circulaire.' });
      return h(
        'div',
        { class: 'stack' },
        h(
          'p',
          { class: 'field__hint' },
          'Chaque nœud indique la durée, les dates au plus tôt et au plus tard et la marge totale ; le chemin critique est en trait épais (mention « CRITIQUE »).',
        ),
        createPertChart({
          tasks: data.tasks.filter((t) => t.kind !== 'phase'),
          milestones: data.milestones,
          analysis: data.analysis,
          onSelect: openItem,
        }),
      );
    }

    function baselineView() {
      const data = state.data;
      const box = h('div', { class: 'stack' });
      if (!data.baselines.length) {
        box.append(h('p', { class: 'empty' }, 'Aucune baseline : définissez-en une pour comparer le planning réel au planning prévu.'));
        return box;
      }
      const picker = h(
        'select',
        {
          class: 'input',
          'aria-label': 'Baseline de référence',
          onChange: (e) => {
            state.baselineId = e.target.value;
            fill();
          },
        },
        ...data.baselines.map((b) =>
          h(
            'option',
            { value: b.id, selected: b.id === (state.baselineId ?? data.baselines[0].id) },
            `${b.name} (${new Date(b.createdAt).toLocaleDateString('fr-FR')})`,
          ),
        ),
      );
      const result = h('div', { class: 'stack' }, loadingBlock());
      async function fill() {
        try {
          const cmp = await service.compareBaseline(projectId, state.baselineId ?? data.baselines[0].id);
          const days = (n) => (n === undefined ? '—' : n === 0 ? '0' : `${n > 0 ? '+' : ''}${n} j`);
          result.replaceChildren(
            h(
              'p',
              { role: 'status' },
              `Fin prévue (baseline) : ${formatDate(cmp.summary.baselineFinish)} — fin actuelle : ${formatDate(cmp.summary.currentFinish)} — écart : ${days(cmp.summary.finishVariance)}. ${cmp.summary.lateCount} élément(s) en retard, ${cmp.summary.addedCount} ajouté(s), ${cmp.summary.removedCount} supprimé(s).`,
            ),
            table({
              caption: 'Comparaison prévu / réalisé / restant',
              columns: [
                { key: 'name', label: 'Élément', render: (r) => `${r.kind === 'milestone' ? '◆ ' : ''}${r.name}` },
                { key: 'baselineEnd', label: 'Fin prévue', render: (r) => formatDate(r.baselineEnd) },
                { key: 'currentEnd', label: 'Fin actuelle', render: (r) => formatDate(r.currentEnd) },
                { key: 'endVariance', label: 'Écart de fin', render: (r) => days(r.endVariance) },
                {
                  key: 'plannedDays',
                  label: 'Prévu',
                  render: (r) => (r.plannedDays === null || r.plannedDays === undefined ? '—' : `${r.plannedDays} j`),
                },
                { key: 'doneDays', label: 'Réalisé', render: (r) => (r.doneDays === undefined ? '—' : `${r.doneDays} j`) },
                { key: 'remainingDays', label: 'Restant', render: (r) => (r.remainingDays === undefined ? '—' : `${r.remainingDays} j`) },
                { key: 'state', label: 'État', render: (r) => badge({ label: STATE_LABEL[r.state], tone: STATE_TONE[r.state] }) },
              ],
              rows: cmp.rows,
            }),
          );
        } catch (error) {
          result.replaceChildren(alert({ level: 'error', message: toUserMessage(error) }));
        }
      }
      fill();
      box.append(h('label', {}, 'Baseline de référence ', picker), result);
      return box;
    }

    const VIEW_BUILDERS = {
      gantt: ganttView,
      kanban: kanbanView,
      pert: pertView,
      calendrier: calendarView,
      tableau: tableView,
      baseline: baselineView,
    };
    const paintView = () => viewHost.replaceChildren(VIEW_BUILDERS[view]());

    // ---- Page ----------------------------------------------------------------------------------------------------
    function paint() {
      const data = state.data;
      const errors = data.issues.filter((i) => i.severity === 'error').length;
      const filterSelect = (name, label, options) =>
        h(
          'label',
          { class: 'filters__item' },
          label,
          ' ',
          h(
            'select',
            {
              class: 'input',
              name,
              onChange: (e) => {
                state.filters = { ...state.filters, [name]: e.target.value || undefined };
                paintView();
              },
            },
            h('option', { value: '' }, 'Tous'),
            ...options.map(([value, text]) => h('option', { value, selected: state.filters[name] === value }, text)),
          ),
        );
      const phases = data.tasks.filter((t) => t.kind === 'phase');

      const issuesBlock = h(
        'details',
        { class: 'issues', open: errors > 0, 'data-role': 'issues' },
        h('summary', {}, `Anomalies du planning (${data.issues.length})`),
        data.issues.length
          ? h(
              'ul',
              {},
              ...data.issues.map((i) => h('li', { 'data-code': i.code }, h('strong', {}, `${SEVERITY_LABEL[i.severity]} : `), i.message)),
            )
          : h('p', { class: 'empty' }, 'Aucune anomalie détectée.'),
      );

      const tools = editable()
        ? h(
            'div',
            { class: 'toolbar', 'data-role': 'planning-tools' },
            button({
              label: 'Nouvelle tâche',
              variant: 'primary',
              onClick: () => openTaskForm({ data, onSubmit: submit((input) => service.createTask(projectId, input), 'Tâche créée.') }),
              attrs: { 'data-action': 'new-task' },
            }),
            button({
              label: 'Nouvelle phase',
              onClick: () => openPhaseForm({ onSubmit: submit((input) => service.createPhase(projectId, input), 'Phase créée.') }),
              attrs: { 'data-action': 'new-phase' },
            }),
            button({
              label: 'Nouveau jalon',
              onClick: () =>
                openMilestoneForm({ data, onSubmit: submit((input) => service.createMilestone(projectId, input), 'Jalon créé.') }),
              attrs: { 'data-action': 'new-milestone' },
            }),
            button({
              label: 'Recalculer le planning',
              onClick: act(async () => {
                const r = await service.recompute(projectId);
                return { ...r, status: r.status };
              }, 'Planning recalculé.'),
              attrs: { 'data-action': 'recompute' },
            }),
            button({
              label: 'Définir une baseline',
              onClick: () =>
                openBaselineForm({ onSubmit: submit((input) => service.setBaseline(projectId, input), 'Baseline enregistrée.') }),
              attrs: { 'data-action': 'set-baseline' },
            }),
          )
        : alert({
            level: 'info',
            message:
              'Planning en lecture seule : seuls les gestionnaires et les administrateurs peuvent le modifier (ou le projet est archivé).',
          });

      const nav = h(
        'nav',
        { 'aria-label': 'Vues du planning', class: 'view-nav' },
        ...VIEWS.map(([slug, label]) =>
          h(
            'a',
            {
              class: `btn btn--${slug === view ? 'primary' : 'secondary'}`,
              href: `#/projets/${projectId}/planning/${slug}`,
              'aria-current': slug === view ? 'page' : null,
            },
            label,
          ),
        ),
      );
      const filters = ['gantt', 'kanban', 'calendrier', 'tableau'].includes(view)
        ? h(
            'div',
            { class: 'toolbar filters-bar', role: 'group', 'aria-label': 'Filtres du planning' },
            filterSelect(
              'assigneeId',
              'Responsable',
              data.resources.map((r) => [r.id, r.displayName]),
            ),
            view !== 'kanban'
              ? filterSelect(
                  'status',
                  'Statut',
                  data.workflow.map((s) => [s.code, s.label]),
                )
              : null,
            filterSelect(
              'phaseId',
              'Phase',
              phases.map((p) => [p.id, p.name]),
            ),
            filterSelect(
              'priority',
              'Priorité',
              PRIORITIES.map((p) => [p.code, p.label]),
            ),
          )
        : null;

      viewHost = h('div', { 'data-role': 'planning-view', 'data-view': view });
      replace(
        host,
        h('p', {}, h('a', { href: `#/projets/${projectId}` }, '← Fiche projet')),
        h('h1', {}, `Planning : ${data.project.name}`),
        issuesBlock,
        tools,
        nav,
        filters,
        viewHost,
      );
      paintView();
    }

    const root = h('div', { class: 'stack' }, host);
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['tasks', 'projects', 'resources', 'settings'].includes(domain)) reload();
    });
    reload();
    return root;
  };
}
