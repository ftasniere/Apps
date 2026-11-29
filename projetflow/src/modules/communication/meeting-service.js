/**
 * Service « réunions » : comités, revues, ateliers, points d'équipe ; ordre du jour, participants et absents, sujets, décisions,
 * actions (responsable et échéance obligatoires), risques, compte rendu généré depuis un modèle. Les décisions passent par le
 * service de gouvernance, les actions deviennent des tâches du planning : aucune donnée n'est dupliquée.
 */
import { newId } from '../../core/ids.js';
import { normalizeText } from '../../core/text.js';
import { paginate } from '../documents/document-search.js';
import { renderBody, vocabularyOf } from '../documents/document-template-engine.js';
import { LIMITS, MEETING_TYPES, MESSAGE_BLOCKS, MESSAGE_VARIABLES, labelOf } from './communication-model.js';
import { STANDARD_MESSAGE_TEMPLATES } from './default-message-templates.js';
import { validateMeeting } from './communication-validators.js';
import { invalid, notFound, rule } from './communication-context.js';

const VOCAB = vocabularyOf(MESSAGE_VARIABLES, MESSAGE_BLOCKS);
export const MEETING_STATUSES = Object.freeze([
  { code: 'planned', label: 'Planifiée' },
  { code: 'held', label: 'Tenue' },
  { code: 'cancelled', label: 'Annulée' },
]);
export const ACTION_STATUSES = Object.freeze([
  { code: 'open', label: 'À faire' },
  { code: 'done', label: 'Faite' },
]);
const FIELDS = [
  'type',
  'title',
  'scheduledAt',
  'duration',
  'location',
  'meetingUrl',
  'organizerId',
  'secretaryId',
  'participants',
  'absentees',
  'agenda',
  'topics',
  'decisions',
  'actions',
  'risks',
  'blockers',
  'attachments',
  'linkedCommitteeId',
  'customFields',
];
const pick = (input = {}) => Object.fromEntries(FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
const withIds = (list, prefix, ctx, extra = () => ({})) =>
  (list ?? []).map((item) => ({ ...extra(item), ...item, id: item.id ?? newId(prefix, { now: ctx.now() }) }));
const frDate = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const frTime = (iso) => (iso?.includes('T') ? iso.slice(11, 16) : '');

export function createMeetingService(ctx, { repo, templatesRepo, governance, planning, documents, customFields }) {
  const { auth } = ctx;
  const resourceIds = async () => new Set((await ctx.resources()).map((r) => r.id));
  const normalise = (m) => ({
    ...m,
    agenda: withIds(m.agenda, 'agd', ctx),
    topics: withIds(m.topics, 'top', ctx),
    decisions: withIds(m.decisions, 'mdc', ctx),
    actions: withIds(m.actions, 'mac', ctx, () => ({ status: 'open', taskId: null })),
    risks: withIds(m.risks, 'mrk', ctx),
  });
  async function load(id) {
    const { meetings } = await repo.snapshot();
    const found = meetings.find((m) => m.id === id);
    if (!found) throw notFound('Réunion');
    try {
      await ctx.project(found.projectId);
    } catch {
      throw notFound('Réunion');
    }
    return ctx.clone(found);
  }
  const write = (id, change, { action }) => ctx.mutate(repo, 'meetings', id, change, { permission: 'communication.meetings', action });
  /** `mutate` attend un retour synchrone : on valide donc avant, puis on applique une fonction pure. */
  async function update(id, buildNext, action) {
    const current = await load(id);
    if (current.status === 'cancelled') throw rule('Une réunion annulée n’est plus modifiable.');
    const ids = await resourceIds();
    const next = normalise(await buildNext(ctx.clone(current)));
    const { valid, errors } = validateMeeting(next, { resourceIds: ids });
    if (!valid) throw invalid(errors, 'La réunion contient des erreurs : ');
    const { after } = await ctx.mutate(repo, 'meetings', id, (m) => ({ ...m, ...next, id: m.id, audit: m.audit }), {
      permission: 'communication.meetings',
      action,
    });
    return after;
  }

  const service = {
    async list(criteria = {}, { page = 1, size = 20 } = {}) {
      const f = criteria.filters ?? {};
      const { meetings } = await repo.snapshot();
      const [projects, people] = await Promise.all([ctx.visibleProjects(), ctx.resources()]);
      const q = normalizeText(criteria.text ?? '');
      const has = (list, v) => !list?.length || list.includes(v);
      const items = meetings
        .filter((m) => projects.has(m.projectId) && has(f.projectIds, m.projectId) && has(f.types, m.type) && has(f.statuses, m.status))
        .filter((m) => (!f.from || m.scheduledAt >= f.from) && (!f.to || m.scheduledAt <= `${f.to}T23:59:59Z`))
        .filter((m) => !q || normalizeText(`${m.title} ${m.location ?? ''}`).includes(q))
        .sort((a, b) => (criteria.sort?.direction === 'desc' ? -1 : 1) * a.scheduledAt.localeCompare(b.scheduledAt));
      return {
        ...paginate(items, { page, size }),
        projects: Object.fromEntries([...projects].map(([id, p]) => [id, { code: p.code, name: p.name }])),
        people: Object.fromEntries(people.map((r) => [r.id, r.displayName])),
      };
    },
    get: load,

    async create(input) {
      auth.assertCan('communication.meetings');
      const p = await ctx.project(input.projectId);
      const ids = await resourceIds();
      const base = pick(input);
      if (typeof base.title === 'string') base.title = base.title.trim();
      if (customFields) base.customFields = await customFields.prepare('meeting', base.customFields, { entityValues: base });
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          const record = normalise({
            id: newId('mtg', { now: ctx.now() }),
            projectId: p.id,
            status: 'planned',
            location: '',
            meetingUrl: '',
            participants: [],
            absentees: [],
            agenda: [],
            topics: [],
            decisions: [],
            actions: [],
            risks: [],
            blockers: [],
            attachments: [],
            minutes: null,
            customFields: {},
            ...base,
          });
          const { valid, errors } = validateMeeting(record, { resourceIds: ids });
          if (!valid) throw invalid(errors, 'La réunion contient des erreurs : ');
          Object.assign(record, {
            audit: [{ at: stamp, actorId: actor, action: 'communication.meeting.create' }],
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          });
          draft.meetings.push(record);
          created = record;
        },
        { permission: 'communication.meetings' },
      );
      await ctx.log('communication.meeting.create', created, {
        objectType: 'meeting',
        newValue: { title: created.title, type: created.type, scheduledAt: created.scheduledAt },
      });
      return created;
    },

    async update(id, patch) {
      auth.assertCan('communication.meetings');
      const changes = pick(patch);
      if (customFields && changes.customFields !== undefined) {
        const current = await load(id);
        changes.customFields = await customFields.prepare('meeting', changes.customFields, {
          entityValues: { ...current, ...changes },
          previous: current.customFields,
        });
      }
      const after = await update(id, (m) => ({ ...m, ...changes }), 'communication.meeting.update');
      await ctx.log('communication.meeting.update', after, { objectType: 'meeting', newValue: { fields: Object.keys(changes) } });
      return after;
    },

    async markHeld(id) {
      auth.assertCan('communication.meetings');
      const after = await update(id, (m) => ({ ...m, status: 'held' }), 'communication.meeting.update');
      await ctx.log('communication.meeting.update', after, { objectType: 'meeting', newValue: { status: 'held' } });
      return after;
    },
    async cancel(id, reason) {
      auth.assertCan('communication.meetings');
      if (!String(reason ?? '').trim()) throw invalid({ reason: 'Un motif est obligatoire pour annuler une réunion.' });
      const current = await load(id);
      if (current.status === 'cancelled') throw rule('Cette réunion est déjà annulée.');
      const { after } = await write(id, (m) => ({ ...m, status: 'cancelled' }), { action: 'communication.meeting.cancel' });
      await ctx.log('communication.meeting.cancel', after, { objectType: 'meeting', reason: String(reason).trim() });
      return after;
    },

    // --- Actions : responsable et échéance obligatoires -------------------------------------------------------------------------
    async addAction(id, action) {
      auth.assertCan('communication.meetings');
      const after = await update(
        id,
        (m) => ({ ...m, actions: [...m.actions, { status: 'open', ...action }] }),
        'communication.meeting.action',
      );
      await ctx.log('communication.meeting.action', after, { objectType: 'meeting', newValue: { added: action.title } });
      return after.actions.at(-1);
    },
    async updateAction(id, actionId, patch) {
      auth.assertCan('communication.meetings');
      const after = await update(
        id,
        (m) => {
          if (!m.actions.some((a) => a.id === actionId)) throw notFound('Action');
          return { ...m, actions: m.actions.map((a) => (a.id === actionId ? { ...a, ...patch, id: a.id } : a)) };
        },
        'communication.meeting.action',
      );
      await ctx.log('communication.meeting.action', after, {
        objectType: 'meeting',
        newValue: { updated: actionId, fields: Object.keys(patch) },
      });
      return after.actions.find((a) => a.id === actionId);
    },
    /** L'action devient une TÂCHE du planning (responsable repris) ; elle garde le lien vers la tâche créée. */
    async actionToTask(id, actionId) {
      auth.assertCan('communication.meetings');
      const meeting = await load(id);
      const action = meeting.actions.find((a) => a.id === actionId);
      if (!action) throw notFound('Action');
      if (action.taskId) throw rule('Une tâche existe déjà pour cette action.', 'taskId');
      if (!planning) throw rule('Le planning n’est pas disponible.');
      const { task } = await planning.service.createTask(meeting.projectId, {
        name: action.title,
        assigneeId: action.ownerId,
        durationDays: 1,
      });
      await update(
        id,
        (m) => ({ ...m, actions: m.actions.map((a) => (a.id === actionId ? { ...a, taskId: task.id } : a)) }),
        'communication.meeting.action',
      );
      await ctx.log('communication.meeting.action', meeting, { objectType: 'meeting', newValue: { task: task.id, action: actionId } });
      return task;
    },
    /** La décision de réunion devient une DÉCISION de la gouvernance (nouvelle version chaînée gérée par ce module). */
    async decisionToGovernance(id, entryId) {
      auth.assertCan('communication.meetings');
      const meeting = await load(id);
      const entry = meeting.decisions.find((d) => d.id === entryId);
      if (!entry) throw notFound('Décision');
      if (entry.decisionId) throw rule('Cette décision est déjà enregistrée dans la gouvernance.', 'decisionId');
      if (!governance) throw rule('La gouvernance n’est pas disponible.');
      const decision = await governance.decisions.create(meeting.projectId, { subject: entry.subject });
      await update(
        id,
        (m) => ({
          ...m,
          decisions: m.decisions.map((d) => (d.id === entryId ? { ...d, decisionId: decision.id, status: decision.status } : d)),
        }),
        'communication.meeting.update',
      );
      await ctx.log('communication.meeting.update', meeting, { objectType: 'meeting', newValue: { decision: decision.id } });
      return decision;
    },

    // --- Compte rendu --------------------------------------------------------------------------------------------------------------
    /** Données du modèle de compte rendu : participants (présents ou absents), points, décisions, actions. */
    async minutesData(meeting) {
      const people = await ctx.resources();
      const name = (rid) => people.find((r) => r.id === rid)?.displayName ?? '';
      return {
        reunion: {
          titre: meeting.title,
          type: labelOf(MEETING_TYPES, meeting.type),
          date: frDate(meeting.scheduledAt),
          heure: frTime(meeting.scheduledAt),
          lieu: meeting.meetingUrl || meeting.location || '',
          animateur: name(meeting.organizerId),
          secretaire: name(meeting.secretaryId),
        },
        participants: [
          ...meeting.participants.map((rid) => ({ nom: name(rid), presence: 'Présent' })),
          ...meeting.absentees.map((rid) => ({ nom: name(rid), presence: 'Absent' })),
        ],
        points: (meeting.topics.length ? meeting.topics : meeting.agenda).map((t) => ({ titre: t.title, notes: t.notes ?? '' })),
        decisions: meeting.decisions.map((d) => ({ sujet: d.subject, statut: d.status ?? '', date: frDate(meeting.scheduledAt) })),
        actions: meeting.actions.map((a) => ({ titre: a.title, responsable: name(a.ownerId), echeance: frDate(a.dueDate) })),
      };
    },
    /** Génère le compte rendu depuis un modèle (identifiant, ou le premier modèle « compte rendu » actif, ou le modèle standard). */
    async generateMinutes(id, { templateId = null } = {}) {
      auth.assertCan('communication.meetings');
      const meeting = await load(id);
      if (meeting.status === 'cancelled') throw rule('Une réunion annulée n’a pas de compte rendu.');
      const { messageTemplates } = await templatesRepo.snapshot();
      const template = templateId
        ? messageTemplates.find((t) => t.id === templateId)
        : (messageTemplates.find((t) => t.type === 'minutes' && t.active !== false) ?? null);
      if (templateId && !template) throw notFound('Modèle');
      const body = template?.body ?? STANDARD_MESSAGE_TEMPLATES.find((t) => t.type === 'minutes').body;
      const project = await ctx.project(meeting.projectId);
      const data = {
        ...(await this.minutesData(meeting)),
        projet: { nom: project.name, code: project.code },
        date: { jour: frDate(ctx.today()) },
        organisation: { nom: '' },
      };
      const content = renderBody(body, data, VOCAB);
      if (content.length > LIMITS.content) throw invalid({ minutes: 'Le compte rendu dépasse la taille autorisée.' });
      const { after } = await write(
        id,
        (m, { stamp }) => ({
          ...m,
          minutes: {
            ...(m.minutes ?? {}),
            content,
            generatedAt: stamp,
            templateId: template?.id ?? null,
            documentId: m.minutes?.documentId ?? null,
          },
        }),
        { action: 'communication.meeting.minutes' },
      );
      await ctx.log('communication.meeting.minutes', after, {
        objectType: 'meeting',
        newValue: { templateId: template?.id ?? 'standard', length: content.length },
      });
      return after;
    },
    /** Enregistre le compte rendu comme DOCUMENT de la bibliothèque (type « compte rendu ») ; le texte alimente la recherche. */
    async saveMinutesAsDocument(id) {
      auth.assertCan('communication.meetings');
      const meeting = await load(id);
      if (!meeting.minutes?.content) throw rule('Générez d’abord le compte rendu.', 'minutes');
      if (!documents) throw rule('La documentation n’est pas disponible.');
      if (meeting.minutes.documentId) throw rule('Ce compte rendu est déjà enregistré dans la bibliothèque.', 'minutes');
      const doc = await documents.service.create({
        projectId: meeting.projectId,
        title: `Compte rendu — ${meeting.title}`.slice(0, 160),
        type: 'minutes',
        description: `Réunion du ${frDate(meeting.scheduledAt)}`,
        indexedText: meeting.minutes.content.slice(0, 20_000),
      });
      await write(id, (m) => ({ ...m, minutes: { ...m.minutes, documentId: doc.id } }), { action: 'communication.meeting.minutes' });
      await ctx.log('communication.meeting.minutes', meeting, { objectType: 'meeting', newValue: { documentId: doc.id } });
      return doc;
    },

    /** Réunions à venir (non annulées) et actions en retard : alimentent le tableau de bord et les alertes. */
    async upcoming(projectId = null, limit = 5) {
      const { meetings } = await repo.snapshot();
      const projects = await ctx.visibleProjects();
      const now = ctx.stamp();
      return meetings
        .filter(
          (m) =>
            projects.has(m.projectId) &&
            (!projectId || m.projectId === projectId) &&
            m.status === 'planned' &&
            m.scheduledAt >= now.slice(0, 16),
        )
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
        .slice(0, limit);
    },
    async overdueActions(projectId = null) {
      const { meetings } = await repo.snapshot();
      const projects = await ctx.visibleProjects();
      const today = ctx.today();
      return meetings
        .filter((m) => projects.has(m.projectId) && (!projectId || m.projectId === projectId) && m.status !== 'cancelled')
        .flatMap((m) =>
          m.actions
            .filter((a) => a.status !== 'done' && a.dueDate < today)
            .map((a) => ({ ...a, meetingId: m.id, meetingTitle: m.title, projectId: m.projectId })),
        );
    },
  };
  return service;
}
