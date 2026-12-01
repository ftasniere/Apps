/** Plan de communication d'un projet : objectifs, publics, messages clés, canaux, éléments planifiés et indicateurs. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { AUDIENCES, CHANNELS, FREQUENCIES, labelOf } from '../../modules/communication/communication-model.js';
import { ITEM_STATUSES } from '../../modules/communication/communication-plan-service.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { communicationNav, optionsOf, projectSelect, toLocalInput, toStored } from '../components/communication-ui.js';
import { peopleChecklist, readChecklist } from '../components/document-ui.js';
import { field, governanceForm, selectField, textareaField } from '../components/governance-fields.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, loadingBlock } from './page-helpers.js';

const lines = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean);
const asPeople = (items) => items.map((i) => ({ id: i.code, displayName: i.label }));

export function createCommunicationPlanPage({ comm, auth, notifier, router, onDataChanged }) {
  return function render(ctx = { params: {} }) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    const state = { projectId: ctx.params?.projectId ?? null, directory: null };
    const canEdit = auth.can('communication.update');

    const reload = async () => {
      await load();
      onDataChanged?.();
    };
    async function load() {
      try {
        state.directory ??= await comm.communications.directory();
        const { projects, people } = state.directory;
        if (!projects.length) return replace(host, alert({ level: 'info', message: 'Aucun projet visible : créez d’abord un projet.' }));
        state.projectId = projects.some((p) => p.id === state.projectId) ? state.projectId : projects[0].id;
        const [plan, indicators] = await Promise.all([comm.plan.get(state.projectId), comm.plan.indicators(state.projectId)]);
        const name = (id) => people.find((p) => p.id === id)?.displayName ?? '—';
        const item = (it) =>
          h(
            'div',
            { class: 'row-actions' },
            it.communicationId
              ? h('a', { href: `#/communication/${it.communicationId}` }, 'Voir la communication')
              : auth.can('communication.create')
                ? button({
                    label: 'Créer la communication',
                    variant: 'ghost',
                    attrs: { 'data-action': 'materialize', 'aria-label': `Créer la communication de ${it.title}` },
                    onClick: async () => {
                      try {
                        const created = await comm.plan.materialize(state.projectId, it.id);
                        notify('success', 'Communication créée en brouillon.');
                        router.navigate(`/communication/${created.id}`);
                      } catch (error) {
                        notify('error', toUserMessage(error));
                      }
                    },
                  })
                : null,
            canEdit
              ? button({
                  label: 'Modifier',
                  variant: 'ghost',
                  onClick: () => itemForm(it),
                  attrs: { 'data-action': 'edit-item', 'aria-label': `Modifier ${it.title}` },
                })
              : null,
            canEdit
              ? button({
                  label: 'Retirer',
                  variant: 'ghost',
                  attrs: { 'data-action': 'remove-item', 'aria-label': `Retirer ${it.title}` },
                  onClick: () =>
                    confirmDialog({
                      title: 'Retirer l’élément du plan',
                      message: `Retirer « ${it.title} » du plan ? Les communications déjà créées ne sont pas supprimées.`,
                      confirmLabel: 'Retirer',
                      danger: true,
                      onConfirm: async () => {
                        await comm.plan.removeItem(state.projectId, it.id);
                        notify('success', 'Élément retiré.');
                        await reload();
                      },
                    }),
                })
              : null,
          );
        replace(
          host,
          projectSelect({ projects, value: state.projectId, onChange: (id) => ((state.projectId = id), load()) }),
          kpiGrid(
            [
              kpiCard({ id: 'planned', label: 'Communications prévues', value: indicators.planned }),
              kpiCard({ id: 'done', label: 'Réalisées', value: indicators.done, tone: 'success' }),
              kpiCard({ id: 'late', label: 'En retard', value: indicators.late, tone: indicators.late ? 'danger' : 'neutral' }),
              kpiCard({ id: 'awaiting', label: 'En attente de validation', value: indicators.awaitingValidation }),
            ],
            'Indicateurs du plan',
          ),
          h(
            'div',
            { class: 'toolbar' },
            canEdit
              ? button({
                  label: plan ? 'Modifier le plan' : 'Créer le plan de communication',
                  variant: 'primary',
                  onClick: () => planForm(plan),
                  attrs: { 'data-action': 'edit-plan' },
                })
              : null,
            canEdit && plan
              ? button({ label: 'Ajouter un élément', onClick: () => itemForm(null), attrs: { 'data-action': 'new-item' } })
              : null,
          ),
          plan
            ? h(
                'div',
                { class: 'stack' },
                h('h2', {}, 'Objectifs'),
                plan.objectives.length
                  ? h('ul', {}, ...plan.objectives.map((o) => h('li', {}, o)))
                  : h('p', { class: 'muted' }, 'Aucun objectif défini.'),
                h('h2', {}, 'Publics cibles et messages clés'),
                table({
                  caption: 'Messages clés par audience',
                  emptyText: 'Aucun public cible défini.',
                  columns: [
                    { key: 'audience', label: 'Audience', render: (a) => labelOf(AUDIENCES, a.audience) },
                    { key: 'message', label: 'Message clé', render: (a) => a.message || '—' },
                  ],
                  rows: plan.audiences.map((a) => ({ audience: a, message: plan.keyMessages.find((m) => m.audience === a)?.message })),
                }),
                h(
                  'p',
                  {},
                  `Canaux : ${plan.channels.map((c) => labelOf(CHANNELS, c)).join(', ') || '—'} · Fréquence : ${labelOf(FREQUENCIES, plan.frequency)} · Responsable : ${name(plan.ownerId)}`,
                ),
                h('h2', {}, 'Éléments planifiés'),
                table({
                  caption: 'Éléments du plan de communication',
                  emptyText: 'Aucun élément planifié.',
                  columns: [
                    { key: 'title', label: 'Élément' },
                    { key: 'audience', label: 'Audience', render: (i) => labelOf(AUDIENCES, i.audience) },
                    { key: 'channel', label: 'Canal', render: (i) => labelOf(CHANNELS, i.channel) },
                    { key: 'frequency', label: 'Fréquence', render: (i) => (i.frequency ? labelOf(FREQUENCIES, i.frequency) : '—') },
                    { key: 'dueDate', label: 'Date', render: (i) => (i.dueDate ? formatDate(i.dueDate.slice(0, 10)) : '—') },
                    { key: 'ownerId', label: 'Responsable', render: (i) => name(i.ownerId) },
                    { key: 'status', label: 'Statut', render: (i) => labelOf(ITEM_STATUSES, i.status) },
                    { key: 'actions', label: 'Actions', render: item },
                  ],
                  rows: plan.items,
                }),
              )
            : alert({ level: 'info', message: 'Ce projet n’a pas encore de plan de communication.' }),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    function planForm(plan) {
      const people = state.directory.people;
      governanceForm({
        title: plan ? 'Modifier le plan de communication' : 'Créer le plan de communication',
        submitLabel: 'Enregistrer',
        fields: [
          textareaField({
            label: 'Objectifs de communication (un par ligne)',
            name: 'objectives',
            value: (plan?.objectives ?? []).join('\n'),
            rows: 4,
          }),
          peopleChecklist({ legend: 'Publics cibles', prefix: 'audience', people: asPeople(AUDIENCES), selected: plan?.audiences ?? [] }),
          ...AUDIENCES.map((a) =>
            textareaField({
              label: `Message clé — ${a.label}`,
              name: `message.${a.code}`,
              value: plan?.keyMessages.find((m) => m.audience === a.code)?.message ?? '',
              rows: 2,
            }),
          ),
          peopleChecklist({ legend: 'Canaux', prefix: 'channel', people: asPeople(CHANNELS), selected: plan?.channels ?? [] }),
          selectField({
            label: 'Fréquence générale',
            name: 'frequency',
            options: optionsOf(FREQUENCIES),
            value: plan?.frequency ?? 'monthly',
          }),
          selectField({
            label: 'Responsable de la communication',
            name: 'ownerId',
            empty: '—',
            options: people.map((p) => ({ value: p.id, label: p.displayName })),
            value: plan?.ownerId ?? state.directory.me.resourceId ?? '',
          }),
        ],
        onSubmit: async (v) => {
          const audiences = readChecklist(v, 'audience');
          await comm.plan.save(state.projectId, {
            objectives: lines(v.objectives),
            audiences,
            keyMessages: audiences
              .filter((a) => String(v[`message.${a}`] ?? '').trim())
              .map((a) => ({ audience: a, message: v[`message.${a}`].trim() })),
            channels: readChecklist(v, 'channel'),
            frequency: v.frequency,
            ownerId: v.ownerId || null,
          });
          notify('success', 'Plan de communication enregistré.');
          await reload();
        },
      });
    }

    function itemForm(it) {
      const people = state.directory.people;
      governanceForm({
        title: it ? 'Modifier l’élément du plan' : 'Nouvel élément du plan',
        submitLabel: 'Enregistrer',
        fields: [
          field({ label: 'Élément', name: 'title', value: it?.title ?? '', required: true, autocomplete: 'off' }),
          selectField({ label: 'Audience', name: 'audience', options: optionsOf(AUDIENCES), value: it?.audience ?? 'project_team' }),
          selectField({ label: 'Canal', name: 'channel', options: optionsOf(CHANNELS), value: it?.channel ?? 'email' }),
          selectField({ label: 'Fréquence', name: 'frequency', options: optionsOf(FREQUENCIES), empty: '—', value: it?.frequency ?? '' }),
          selectField({
            label: 'Responsable',
            name: 'ownerId',
            empty: '—',
            options: people.map((p) => ({ value: p.id, label: p.displayName })),
            value: it?.ownerId ?? '',
          }),
          field({ label: 'Date de diffusion', name: 'dueDate', type: 'datetime-local', value: toLocalInput(it?.dueDate) }),
          selectField({ label: 'Statut', name: 'status', options: optionsOf(ITEM_STATUSES), value: it?.status ?? 'planned' }),
          field({ label: 'Pièce jointe : nom', name: 'attName', value: it?.attachment?.name ?? '', autocomplete: 'off' }),
          field({ label: 'Pièce jointe : lien https', name: 'attLink', value: it?.attachment?.link ?? '', autocomplete: 'off' }),
        ],
        onSubmit: async (v) => {
          await comm.plan.saveItem(state.projectId, {
            ...(it ? { id: it.id } : {}),
            title: v.title,
            audience: v.audience,
            channel: v.channel,
            frequency: v.frequency || undefined,
            ownerId: v.ownerId || null,
            dueDate: toStored(v.dueDate),
            status: v.status,
            attachment: v.attName ? { name: v.attName, link: v.attLink } : undefined,
          });
          notify('success', 'Élément enregistré.');
          await reload();
        },
      });
    }

    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Plan de communication'), communicationNav('/communication/plan'), host);
  };
}
