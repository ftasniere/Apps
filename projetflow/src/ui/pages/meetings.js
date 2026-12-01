/** Réunions : liste, fiche (ordre du jour, participants, décisions, actions, risques) et comptes rendus. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { MEETING_TYPES, labelOf } from '../../modules/communication/communication-model.js';
import { ACTION_STATUSES, MEETING_STATUSES } from '../../modules/communication/meeting-service.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { communicationNav, optionsOf } from '../components/communication-ui.js';
import { field, governanceForm, selectField } from '../components/governance-fields.js';
import { meetingMinutes } from '../components/meeting-minutes.js';
import { openMeetingForm } from '../components/meeting-form.js';
import { tabs } from '../components/tabs.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, formatDateTime, loadingBlock } from './page-helpers.js';

const TONE = { planned: 'info', held: 'success', cancelled: 'neutral' };
const statusBadge = (m) => badge({ label: labelOf(MEETING_STATUSES, m.status), tone: TONE[m.status] ?? 'neutral' });

export function createMeetingsPage({ comm, auth, notifier, router, onDataChanged, autoCreate = false }) {
  return function render(ctx = { params: {} }) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    const state = { filters: {}, page: 1 };
    async function load() {
      try {
        const [result, directory] = await Promise.all([
          comm.meetings.list({ filters: state.filters, sort: { direction: 'desc' } }, { page: state.page, size: 20 }),
          comm.communications.directory(),
        ]);
        const projectId = ctx.params?.id ?? directory.projects[0]?.id;
        const typeField = selectField({
          label: 'Type',
          name: 'type',
          options: optionsOf(MEETING_TYPES),
          empty: 'Tous',
          value: state.filters.types?.[0] ?? '',
        });
        const statusField = selectField({
          label: 'Statut',
          name: 'status',
          options: optionsOf(MEETING_STATUSES),
          empty: 'Tous',
          value: state.filters.statuses?.[0] ?? '',
        });
        if (autoCreate && projectId && !host.dataset.opened && auth.can('communication.meetings')) {
          host.dataset.opened = 'yes';
          openForm(directory, projectId);
        }
        const set = (patch) => ((state.filters = { ...state.filters, ...patch }), (state.page = 1), load());
        replace(
          host,
          h(
            'div',
            { class: 'toolbar' },
            auth.can('communication.meetings') && projectId
              ? button({
                  label: 'Nouvelle réunion',
                  variant: 'primary',
                  onClick: () => create(directory, projectId),
                  attrs: { 'data-action': 'new-meeting' },
                })
              : null,
          ),
          h(
            'div',
            { class: 'toolbar' },
            typeField,
            statusField,
            button({
              label: 'Filtrer',
              onClick: () => {
                const type = typeField.querySelector('select').value;
                const status = statusField.querySelector('select').value;
                set({ types: type ? [type] : undefined, statuses: status ? [status] : undefined });
              },
              attrs: { 'data-action': 'filter-meetings' },
            }),
          ),
          h('p', { role: 'status', 'data-role': 'result-count' }, `${result.total} réunion(s)`),
          table({
            caption: 'Réunions',
            emptyText: 'Aucune réunion.',
            columns: [
              { key: 'title', label: 'Réunion', render: (m) => h('a', { href: `#/communication/reunions/${m.id}` }, m.title) },
              { key: 'type', label: 'Type', render: (m) => labelOf(MEETING_TYPES, m.type) },
              { key: 'scheduledAt', label: 'Date', render: (m) => formatDateTime(m.scheduledAt) },
              { key: 'project', label: 'Projet', render: (m) => result.projects[m.projectId]?.code ?? '' },
              { key: 'organizer', label: 'Animateur', render: (m) => result.people[m.organizerId] ?? '—' },
              { key: 'status', label: 'Statut', render: statusBadge },
            ],
            rows: result.items,
          }),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    function openForm(directory, projectId) {
      openMeetingForm({
        directory,
        projectId,
        onSubmit: async (input) => {
          const created = await comm.meetings.create(input);
          notify('success', 'Réunion créée.');
          onDataChanged?.();
          router.navigate(`/communication/reunions/${created.id}`);
        },
      });
    }
    function create(directory, projectId) {
      const options = directory.projects;
      governanceForm({
        title: 'Projet de la réunion',
        submitLabel: 'Continuer',
        fields: [
          selectField({
            label: 'Projet',
            name: 'projectId',
            options: options.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
            value: projectId,
          }),
        ],
        onSubmit: async (v) => {
          openMeetingForm({
            directory,
            projectId: v.projectId,
            onSubmit: async (input) => {
              const created = await comm.meetings.create(input);
              notify('success', 'Réunion créée.');
              onDataChanged?.();
              router.navigate(`/communication/reunions/${created.id}`);
            },
          });
        },
      });
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Réunions et comptes rendus'), communicationNav('/communication/reunions'), host);
  };
}

export function createMeetingDetailPage({ comm, auth, notifier, router, onDataChanged, contextual = null }) {
  return function render(ctx) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const id = ctx.params.id;
    const notify = (level, message) => notifier.notify({ level, message });
    const can = (p) => auth.can(p);
    const guard =
      (task, success) =>
      async (...args) => {
        try {
          await task(...args);
          if (success) notify('success', success);
          onDataChanged?.();
          await load();
        } catch (error) {
          notify('error', toUserMessage(error));
        }
      };
    async function load() {
      try {
        const [m, directory, templates] = await Promise.all([
          comm.meetings.get(id),
          comm.communications.directory(),
          comm.templates.list({ type: 'minutes' }),
        ]);
        const people = Object.fromEntries(directory.people.map((p) => [p.id, p.displayName]));
        const name = (pid) => people[pid] ?? '—';
        const project = directory.projects.find((p) => p.id === m.projectId);
        const manage = can('communication.meetings') && m.status !== 'cancelled';
        const actionForm = (action = null) =>
          governanceForm({
            title: action ? 'Modifier l’action' : 'Nouvelle action',
            submitLabel: 'Enregistrer',
            intro: 'Un responsable et une échéance sont obligatoires.',
            fields: [
              field({ label: 'Action', name: 'title', value: action?.title ?? '', required: true, autocomplete: 'off' }),
              selectField({
                label: 'Responsable',
                name: 'ownerId',
                options: directory.people.map((p) => ({ value: p.id, label: p.displayName })),
                empty: 'Choisir…',
                value: action?.ownerId ?? '',
                required: true,
              }),
              field({ label: 'Échéance', name: 'dueDate', type: 'date', value: action?.dueDate ?? '', required: true }),
              selectField({ label: 'Statut', name: 'status', options: optionsOf(ACTION_STATUSES), value: action?.status ?? 'open' }),
            ],
            onSubmit: async (v) => {
              const input = { title: v.title, ownerId: v.ownerId, dueDate: v.dueDate, status: v.status };
              if (action) await comm.meetings.updateAction(id, action.id, input);
              else await comm.meetings.addAction(id, input);
              notify('success', 'Action enregistrée.');
              onDataChanged?.();
              await load();
            },
          });
        const header = h(
          'dl',
          { class: 'facts' },
          ...[
            ['Projet', project ? `${project.code} — ${project.name}` : '—'],
            ['Type', labelOf(MEETING_TYPES, m.type)],
            ['Date', `${formatDateTime(m.scheduledAt)}${m.duration ? ` · ${m.duration} min` : ''}`],
            ['Lieu', m.location || '—'],
            [
              'Visioconférence',
              m.meetingUrl
                ? h(
                    'a',
                    { href: m.meetingUrl, target: '_blank', rel: 'noopener noreferrer' },
                    'Rejoindre',
                    h('span', { class: 'visually-hidden' }, ' (s’ouvre dans un nouvel onglet)'),
                  )
                : '—',
            ],
            ['Animateur', name(m.organizerId)],
            ['Secrétaire', name(m.secretaryId)],
          ].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
        );
        replace(
          host,
          h('h2', {}, m.title),
          h('p', {}, statusBadge(m)),
          h(
            'div',
            { class: 'toolbar' },
            contextual?.('meeting', m.id, m.title, m.projectId),
            manage
              ? button({
                  label: 'Modifier',
                  onClick: () =>
                    openMeetingForm({
                      directory,
                      projectId: m.projectId,
                      meeting: m,
                      onSubmit: async (input) => {
                        await comm.meetings.update(id, input);
                        notify('success', 'Réunion modifiée.');
                        await load();
                      },
                    }),
                  attrs: { 'data-action': 'edit-meeting' },
                })
              : null,
            manage && m.status === 'planned'
              ? button({
                  label: 'Marquer comme tenue',
                  onClick: guard(() => comm.meetings.markHeld(id), 'Réunion marquée comme tenue.'),
                  attrs: { 'data-action': 'mark-held' },
                })
              : null,
            manage
              ? button({
                  label: 'Annuler la réunion',
                  attrs: { 'data-action': 'cancel-meeting' },
                  onClick: () =>
                    confirmDialog({
                      title: 'Annuler la réunion',
                      message: `Annuler « ${m.title} » ?`,
                      confirmLabel: 'Annuler la réunion',
                      danger: true,
                      reasonLabel: 'Motif (obligatoire)',
                      onConfirm: async (reason) => {
                        await comm.meetings.cancel(id, reason);
                        notify('success', 'Réunion annulée.');
                        await load();
                      },
                    }),
                })
              : null,
          ),
          m.status === 'cancelled' ? alert({ level: 'warning', message: 'Cette réunion est annulée : elle n’est plus modifiable.' }) : null,
          tabs({
            label: 'Sections de la réunion',
            selected: host.dataset.tab,
            items: [
              {
                id: 'agenda',
                label: 'Ordre du jour',
                content: h(
                  'div',
                  { class: 'stack' },
                  header,
                  h('h3', {}, 'Ordre du jour'),
                  h('ol', {}, ...m.agenda.map((a) => h('li', {}, a.title))),
                  h('h3', {}, 'Sujets traités'),
                  table({
                    caption: 'Sujets traités',
                    emptyText: 'Aucun sujet saisi.',
                    columns: [
                      { key: 'title', label: 'Sujet' },
                      { key: 'notes', label: 'Notes', render: (t) => t.notes || '—' },
                    ],
                    rows: m.topics,
                  }),
                ),
              },
              {
                id: 'people',
                label: 'Participants',
                content: h(
                  'div',
                  { class: 'stack' },
                  h('p', {}, h('strong', {}, 'Présents : '), m.participants.map(name).join(', ') || '—'),
                  h('p', {}, h('strong', {}, 'Absents excusés : '), m.absentees.map(name).join(', ') || '—'),
                ),
              },
              {
                id: 'decisions',
                label: `Décisions (${m.decisions.length})`,
                content: table({
                  caption: 'Décisions de la réunion',
                  emptyText: 'Aucune décision.',
                  columns: [
                    { key: 'subject', label: 'Décision' },
                    {
                      key: 'status',
                      label: 'Gouvernance',
                      render: (d) =>
                        d.decisionId
                          ? h('a', { href: `#/projets/${m.projectId}/gouvernance/decisions` }, 'Enregistrée')
                          : manage
                            ? button({
                                label: 'Enregistrer dans la gouvernance',
                                variant: 'ghost',
                                onClick: guard(
                                  () => comm.meetings.decisionToGovernance(id, d.id),
                                  'Décision enregistrée dans la gouvernance.',
                                ),
                                attrs: {
                                  'data-action': 'decision-to-governance',
                                  'aria-label': `Enregistrer « ${d.subject} » dans la gouvernance`,
                                },
                              })
                            : '—',
                    },
                  ],
                  rows: m.decisions,
                }),
              },
              {
                id: 'actions',
                label: `Actions (${m.actions.length})`,
                content: h(
                  'div',
                  { class: 'stack' },
                  manage
                    ? button({ label: 'Ajouter une action', onClick: () => actionForm(), attrs: { 'data-action': 'add-action' } })
                    : null,
                  table({
                    caption: 'Actions de la réunion',
                    emptyText: 'Aucune action.',
                    columns: [
                      { key: 'title', label: 'Action' },
                      { key: 'ownerId', label: 'Responsable', render: (a) => name(a.ownerId) },
                      { key: 'dueDate', label: 'Échéance', render: (a) => formatDate(a.dueDate) },
                      { key: 'status', label: 'Statut', render: (a) => labelOf(ACTION_STATUSES, a.status) },
                      {
                        key: 'task',
                        label: 'Actions',
                        render: (a) =>
                          manage
                            ? h(
                                'div',
                                { class: 'row-actions' },
                                button({
                                  label: 'Modifier',
                                  variant: 'ghost',
                                  onClick: () => actionForm(a),
                                  attrs: { 'data-action': 'edit-action', 'aria-label': `Modifier l’action ${a.title}` },
                                }),
                                a.taskId
                                  ? h('a', { href: `#/projets/${m.projectId}/planning/tableau` }, 'Tâche créée')
                                  : can('tasks.manage')
                                    ? button({
                                        label: 'Créer une tâche',
                                        variant: 'ghost',
                                        onClick: guard(() => comm.meetings.actionToTask(id, a.id), 'Tâche créée dans le planning.'),
                                        attrs: { 'data-action': 'action-to-task', 'aria-label': `Créer une tâche pour ${a.title}` },
                                      })
                                    : null,
                              )
                            : null,
                      },
                    ],
                    rows: m.actions,
                  }),
                ),
              },
              {
                id: 'risks',
                label: 'Risques et blocages',
                content: h(
                  'div',
                  { class: 'stack' },
                  h('h3', {}, 'Risques évoqués'),
                  h('ul', {}, ...m.risks.map((r) => h('li', {}, r.title))),
                  h('h3', {}, 'Blocages'),
                  h('ul', {}, ...m.blockers.map((b) => h('li', {}, b))),
                ),
              },
              {
                id: 'minutes',
                label: 'Compte rendu',
                content: meetingMinutes({
                  meeting: m,
                  templates,
                  can: { generate: manage, save: can('documents.create') },
                  onGenerate: guard((templateId) => comm.meetings.generateMinutes(id, { templateId }), 'Compte rendu généré.'),
                  onSave: guard(() => comm.meetings.saveMinutesAsDocument(id), 'Compte rendu enregistré dans la bibliothèque.'),
                }),
              },
            ],
          }),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Réunion'), communicationNav('/communication/reunions'), host);
  };
}
