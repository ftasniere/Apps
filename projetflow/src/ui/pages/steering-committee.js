import { safeHref } from '../../core/safe-link.js';
import { h } from '../../core/dom.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { field, governanceForm, lines, openActionForm, optional, textareaField } from '../components/governance-fields.js';
import { MEETING_STATUSES } from '../../modules/governance/steering-committee-service.js';
import { confirmDialog, formatDate } from './page-helpers.js';

const attachmentLines = (attachments = []) => attachments.map((a) => `${a.name} | ${a.link}`).join('\n');
const parseAttachments = (text) =>
  lines(text).map((line) => {
    const [name, ...rest] = line.split('|');
    return { name: name.trim(), link: rest.join('|').trim() };
  });

function openMeetingForm({ meeting, resources, onSubmit }) {
  const chosen = new Set((meeting?.participants ?? []).map((p) => p.resourceId));
  return governanceForm({
    title: meeting ? 'Modifier le comité' : 'Nouveau comité de pilotage',
    submitLabel: meeting ? 'Enregistrer' : 'Créer',
    fields: [
      field({ label: 'Titre', name: 'title', value: meeting?.title ?? '', required: true, autocomplete: 'off' }),
      field({ label: 'Date', name: 'date', type: 'date', value: meeting?.date ?? '', required: true }),
      field({ label: 'Lieu', name: 'location', value: meeting?.location ?? '' }),
      textareaField({
        label: 'Ordre du jour',
        name: 'agenda',
        value: (meeting?.agenda ?? []).map((a) => a.title).join('\n'),
        hint: 'Un point par ligne.',
      }),
      h(
        'fieldset',
        { class: 'field' },
        h('legend', { class: 'field__label' }, 'Participants'),
        ...resources.map((r) =>
          h(
            'label',
            { class: 'checkbox' },
            h('input', { type: 'checkbox', name: `participant.${r.id}`, checked: chosen.has(r.id) }),
            ` ${r.displayName}`,
          ),
        ),
      ),
      textareaField({
        label: 'Pièces jointes (références)',
        name: 'attachments',
        value: attachmentLines(meeting?.attachments),
        hint: 'Une par ligne : Nom | https://lien. Aucun fichier n’est copié.',
      }),
      textareaField({ label: 'Compte rendu', name: 'minutes', value: meeting?.minutes ?? '', rows: 4 }),
    ],
    onSubmit: (v) => {
      const existing = meeting?.agenda ?? [];
      return onSubmit({
        title: v.title,
        date: optional(v.date),
        location: optional(v.location),
        agenda: lines(v.agenda).map((title, i) => (existing[i]?.title === title ? existing[i] : { title })),
        participants: resources.filter((r) => v[`participant.${r.id}`]).map((r) => ({ resourceId: r.id })),
        attachments: parseAttachments(v.attachments),
        minutes: optional(v.minutes),
      });
    },
  });
}

export function createSteeringCommitteeView({ meetings }) {
  return async function committeeView(env) {
    const list = await meetings.list(env.projectId);
    const manage = env.can('decisions.manage');
    const card = (m) => {
      const closed = m.status === 'closed';
      return h(
        'article',
        { class: 'card meeting-card', 'data-meeting': m.id, 'aria-label': m.title },
        h(
          'div',
          { class: 'card__body stack' },
          h('h3', { class: 'card__title' }, `${m.title} — ${formatDate(m.date)}`),
          h(
            'p',
            { class: 'toolbar' },
            badge({ label: MEETING_STATUSES.find((s) => s.code === m.status)?.label ?? m.status, tone: closed ? 'neutral' : 'info' }),
            m.location ? badge({ label: m.location }) : null,
          ),
          m.agenda?.length ? h('ol', { 'aria-label': 'Ordre du jour' }, ...m.agenda.map((a) => h('li', {}, a.title))) : null,
          m.participants?.length
            ? h('p', {}, h('strong', {}, 'Participants : '), m.participants.map((p) => env.resourceName(p.resourceId)).join(', '))
            : null,
          m.decisionIds?.length ? h('p', {}, `${m.decisionIds.length} décision(s) liée(s) : voir l’écran Décisions.`) : null,
          m.actions?.length
            ? h(
                'ul',
                { 'aria-label': 'Actions du comité' },
                ...m.actions.map((a) => h('li', {}, `${a.title} — ${env.resourceName(a.ownerId)}, échéance ${formatDate(a.dueDate)}`)),
              )
            : null,
          m.attachments?.length
            ? h(
                'ul',
                { 'aria-label': 'Pièces jointes' },
                ...m.attachments.map((a) =>
                  h(
                    'li',
                    {},
                    safeHref(a.link)
                      ? h('a', { href: safeHref(a.link), target: '_blank', rel: 'noopener noreferrer' }, a.name)
                      : h('span', {}, `${a.name} (lien non autorisé : ${String(a.link).slice(0, 60)})`),
                  ),
                ),
              )
            : null,
          m.minutes ? h('p', {}, h('strong', {}, 'Compte rendu : '), m.minutes) : null,
          manage
            ? h(
                'div',
                { class: 'toolbar' },
                !closed
                  ? button({
                      label: 'Modifier',
                      onClick: () =>
                        openMeetingForm({
                          meeting: m,
                          resources: env.resources,
                          onSubmit: env.submit((i) => meetings.update(env.projectId, m.id, i), 'Comité mis à jour.'),
                        }),
                      attrs: { 'data-action': 'edit-meeting' },
                    })
                  : null,
                !closed
                  ? button({
                      label: 'Point à décider',
                      onClick: () =>
                        governanceForm({
                          title: 'Nouveau point à décider',
                          submitLabel: 'Créer la décision',
                          fields: [field({ label: 'Sujet', name: 'subject', required: true, autocomplete: 'off' })],
                          onSubmit: env.submit(
                            (v) => meetings.addDecision(env.projectId, m.id, { subject: v.subject }),
                            'Décision créée et liée au comité.',
                          ),
                        }),
                      attrs: { 'data-action': 'meeting-decision' },
                    })
                  : null,
                !closed
                  ? button({
                      label: 'Ajouter une action',
                      onClick: () =>
                        openActionForm({
                          resources: env.resources,
                          onSubmit: env.submit(
                            (a) => meetings.update(env.projectId, m.id, { actions: [...(m.actions ?? []), a] }),
                            'Action ajoutée.',
                          ),
                        }),
                      attrs: { 'data-action': 'meeting-action' },
                    })
                  : null,
                !closed
                  ? button({
                      label: 'Clore',
                      onClick: () =>
                        confirmDialog({
                          title: 'Clore le comité',
                          message: 'Le compte rendu est obligatoire ; un comité clos n’est plus modifiable.',
                          confirmLabel: 'Clore',
                          reasonLabel: 'Compte rendu',
                          onConfirm: async (minutes) => {
                            await meetings.close(env.projectId, m.id, minutes ?? m.minutes);
                            await env.reload();
                          },
                        }),
                      attrs: { 'data-action': 'close-meeting' },
                    })
                  : null,
                !closed
                  ? button({
                      label: 'Supprimer',
                      variant: 'danger',
                      onClick: () =>
                        confirmDialog({
                          title: 'Supprimer le comité',
                          message: `Supprimer « ${m.title} » ?`,
                          confirmLabel: 'Supprimer',
                          danger: true,
                          onConfirm: async () => {
                            await meetings.remove(env.projectId, m.id);
                            await env.reload();
                          },
                        }),
                      attrs: { 'data-action': 'delete-meeting' },
                    })
                  : null,
              )
            : null,
        ),
      );
    };
    return h(
      'div',
      { class: 'stack' },
      manage
        ? button({
            label: 'Nouveau comité',
            variant: 'primary',
            attrs: { 'data-action': 'new-meeting' },
            onClick: () =>
              openMeetingForm({ resources: env.resources, onSubmit: env.submit((i) => meetings.create(env.projectId, i), 'Comité créé.') }),
          })
        : null,
      list.length
        ? h('div', { class: 'stack', 'data-role': 'meeting-list' }, ...list.map(card))
        : h('p', { class: 'empty' }, 'Aucun comité de pilotage.'),
    );
  };
}
