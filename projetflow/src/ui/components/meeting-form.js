/** Formulaire de réunion (création et modification) : modale de saisie ; l'ordre du jour, les sujets et les décisions se saisissent ligne à ligne. */
import { MEETING_TYPES } from '../../modules/communication/communication-model.js';
import { optionsOf, toLocalInput, toStored } from './communication-ui.js';
import { peopleChecklist, readChecklist } from './document-ui.js';
import { field, governanceForm, selectField, textareaField } from './governance-fields.js';

const lines = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean);
const split = (line) => line.split('|').map((x) => x.trim());

/**
 * @param {{ directory: object, projectId: string, meeting?: object|null, onSubmit: (input: object) => Promise<void> }} options
 */
export function openMeetingForm({ directory, projectId, meeting = null, onSubmit }) {
  const people = directory.people;
  const options = people.map((p) => ({ value: p.id, label: p.displayName }));
  return governanceForm({
    title: meeting ? 'Modifier la réunion' : 'Nouvelle réunion',
    submitLabel: 'Enregistrer',
    intro: 'Obligatoires : titre, type, date et heure, animateur et au moins un point à l’ordre du jour.',
    fields: [
      field({ label: 'Titre', name: 'title', value: meeting?.title ?? '', required: true, autocomplete: 'off' }),
      selectField({
        label: 'Type de réunion',
        name: 'type',
        options: optionsOf(MEETING_TYPES),
        value: meeting?.type ?? 'project_review',
        required: true,
      }),
      field({
        label: 'Date et heure',
        name: 'scheduledAt',
        type: 'datetime-local',
        value: toLocalInput(meeting?.scheduledAt),
        required: true,
      }),
      field({ label: 'Durée (minutes)', name: 'duration', type: 'number', value: String(meeting?.duration ?? 60) }),
      field({ label: 'Lieu', name: 'location', value: meeting?.location ?? '', autocomplete: 'off' }),
      field({ label: 'Lien de visioconférence (https)', name: 'meetingUrl', value: meeting?.meetingUrl ?? '', autocomplete: 'off' }),
      selectField({
        label: 'Animateur',
        name: 'organizerId',
        options,
        empty: 'Choisir…',
        value: meeting?.organizerId ?? directory.me.resourceId ?? '',
        required: true,
      }),
      selectField({ label: 'Secrétaire', name: 'secretaryId', options, empty: '—', value: meeting?.secretaryId ?? '' }),
      peopleChecklist({ legend: 'Participants', prefix: 'participant', people, selected: meeting?.participants ?? [] }),
      peopleChecklist({ legend: 'Absents excusés', prefix: 'absentee', people, selected: meeting?.absentees ?? [] }),
      textareaField({
        label: 'Ordre du jour (un point par ligne)',
        name: 'agenda',
        value: (meeting?.agenda ?? []).map((a) => a.title).join('\n'),
        rows: 4,
      }),
      textareaField({
        label: 'Sujets traités (« titre | notes », un par ligne)',
        name: 'topics',
        value: (meeting?.topics ?? []).map((t) => `${t.title} | ${t.notes ?? ''}`).join('\n'),
        rows: 4,
      }),
      textareaField({
        label: 'Décisions (une par ligne)',
        name: 'decisions',
        value: (meeting?.decisions ?? []).map((d) => d.subject).join('\n'),
        rows: 3,
      }),
      textareaField({ label: 'Blocages (un par ligne)', name: 'blockers', value: (meeting?.blockers ?? []).join('\n'), rows: 2 }),
    ],
    onSubmit: async (v) => {
      const keep = (list, key, text) => list.find((x) => x[key] === text);
      await onSubmit({
        projectId,
        title: v.title,
        type: v.type,
        scheduledAt: toStored(v.scheduledAt),
        duration: v.duration ? Number(v.duration) : undefined,
        location: v.location,
        meetingUrl: v.meetingUrl,
        organizerId: v.organizerId || undefined,
        secretaryId: v.secretaryId || null,
        participants: readChecklist(v, 'participant'),
        absentees: readChecklist(v, 'absentee'),
        agenda: lines(v.agenda).map((title) => ({ ...(keep(meeting?.agenda ?? [], 'title', title) ?? {}), title })),
        topics: lines(v.topics).map((line) => {
          const [title, ...notes] = split(line);
          return { ...(keep(meeting?.topics ?? [], 'title', title) ?? {}), title, notes: notes.join(' | ') };
        }),
        decisions: lines(v.decisions).map((subject) => ({ ...(keep(meeting?.decisions ?? [], 'subject', subject) ?? {}), subject })),
        blockers: lines(v.blockers),
      });
    },
  });
}
