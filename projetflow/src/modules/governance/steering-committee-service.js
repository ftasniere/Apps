/**
 * Comités de pilotage : ordre du jour, participants, décisions, actions, pièces jointes (références nom + lien :
 * aucun fichier n'est copié dans les données). Un comité clos devient consultable seulement.
 */
import { newId } from '../../core/ids.js';
import { diffObjects } from '../../core/diff.js';
import { clone, lockedProject, notFound, pick, strip, trimmed, validationError } from './common.js';
import { validateAction, isIsoDate } from './risk-model.js';
import { validateDecision } from './decision-service.js';

export const MEETING_STATUSES = Object.freeze(
  [
    { code: 'planned', label: 'Planifié' },
    { code: 'held', label: 'Tenu' },
    { code: 'closed', label: 'Clos' },
  ].map((s) => Object.freeze(s)),
);

/** Lien d'une pièce jointe : http(s) uniquement (jamais de schéma exécutable de type javascript:). */
export const isSafeLink = (link) => {
  try {
    return ['http:', 'https:'].includes(new URL(link).protocol);
  } catch {
    return false;
  }
};

export function validateMeeting(meeting, ctx = {}) {
  const errors = {};
  const known = (id) => !ctx.resourceIds || ctx.resourceIds.has(id);
  if (!String(meeting.title ?? '').trim()) errors.title = 'Le titre est obligatoire.';
  if (!isIsoDate(meeting.date)) errors.date = 'La date est obligatoire (AAAA-MM-JJ).';
  if (!MEETING_STATUSES.some((s) => s.code === meeting.status)) errors.status = 'Statut inconnu.';
  (meeting.agenda ?? []).forEach((item, i) => {
    if (!String(item.title ?? '').trim()) errors[`agenda.${i}.title`] = 'Le point d’ordre du jour a besoin d’un titre.';
  });
  (meeting.participants ?? []).forEach((p, i) => {
    if (!known(p.resourceId)) errors[`participants.${i}.resourceId`] = 'Participant introuvable.';
  });
  (meeting.attachments ?? []).forEach((a, i) => {
    if (!String(a.name ?? '').trim()) errors[`attachments.${i}.name`] = 'Le nom de la pièce jointe est obligatoire.';
    if (!isSafeLink(a.link)) errors[`attachments.${i}.link`] = 'Lien invalide (http ou https).';
  });
  (meeting.actions ?? []).forEach((a, i) => {
    for (const [key, message] of Object.entries(validateAction(a, ctx).errors)) errors[`actions.${i}.${key}`] = message;
  });
  if (meeting.status === 'closed' && !String(meeting.minutes ?? '').trim())
    errors.minutes = 'Le compte rendu est obligatoire pour clore le comité.';
  return { valid: Object.keys(errors).length === 0, errors };
}

const FIELDS = ['title', 'date', 'location', 'agenda', 'participants', 'minutes', 'attachments', 'actions'];
const OPTIONAL = ['location', 'minutes'];
const withIds = (list = [], prefix, now) => list.map((x) => ({ ...x, id: x.id ?? newId(prefix, { now: now() }) }));

export function createSteeringCommitteeService({ repo, getProject, listResources, auth, audit, now = Date.now }) {
  const actorId = () => auth.state().user?.id ?? null;
  const log = (action, id, projectId, extra = {}) =>
    audit.record({ action, actorId: actorId(), objectType: 'meeting', objectId: id, projectId, ...extra });
  const alive = (m) => !m.deletedAt;
  const ctx = async () => ({ resourceIds: new Set((await listResources()).map((r) => r.id)) });
  async function writable(projectId) {
    const project = await getProject(projectId);
    auth.assertCan('decisions.manage', project);
    if (project.status === 'archived') throw lockedProject();
  }
  const normalize = (meeting) => ({
    ...meeting,
    agenda: withIds(meeting.agenda, 'agd', now),
    attachments: withIds(meeting.attachments, 'att', now),
    actions: withIds(meeting.actions, 'act', now).map((a) => ({ status: 'todo', ...a })),
  });
  const finalize = (meeting, context) => {
    const { valid, errors } = validateMeeting(meeting, context);
    if (!valid) throw validationError(errors, 'Le comité');
    return strip(meeting);
  };
  async function mutate(projectId, id, change, { allowClosed = false } = {}) {
    const context = await ctx();
    let before;
    let after;
    await repo.transact((draft, { stamp, actor }) => {
      const index = draft.meetings.findIndex((m) => m.id === id && m.projectId === projectId && alive(m));
      if (index === -1) throw notFound('Comité');
      before = clone(draft.meetings[index]);
      if (before.status === 'closed' && !allowClosed)
        throw validationError({ status: 'Un comité clos est consultable mais plus modifiable.' }, 'Le comité');
      const next = change(clone(before), { stamp, actor, draft });
      next.updatedAt = stamp;
      next.updatedBy = actor;
      after = finalize(normalize(next), context);
      draft.meetings[index] = after;
    });
    return { before, after };
  }

  return {
    async list(projectId) {
      await getProject(projectId);
      const { meetings } = await repo.snapshot();
      return meetings.filter((m) => m.projectId === projectId && alive(m)).sort((a, b) => (a.date < b.date ? 1 : -1));
    },
    async get(projectId, id) {
      const found = (await this.list(projectId)).find((m) => m.id === id);
      if (!found) throw notFound('Comité');
      return found;
    },
    async create(projectId, input) {
      await writable(projectId);
      const context = await ctx();
      const base = pick(input, FIELDS, OPTIONAL);
      let created;
      await repo.transact((draft, { stamp, actor }) => {
        created = finalize(
          normalize({
            participants: [],
            ...base,
            id: newId('mtg', { now: now() }),
            projectId,
            status: 'planned',
            decisionIds: [],
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          }),
          context,
        );
        draft.meetings.push(created);
      });
      await log('meeting.create', created.id, projectId, { newValue: { title: created.title, date: created.date } });
      return created;
    },
    async update(projectId, id, patch) {
      await writable(projectId);
      const { before, after } = await mutate(projectId, id, (m) => ({ ...m, ...pick(patch, FIELDS, OPTIONAL) }));
      const diff = diffObjects(before, after);
      if (Object.keys(diff.newValue).length) await log('meeting.update', id, projectId, diff);
      return after;
    },
    /** Ajoute un point à décider : crée la décision (en attente) liée au comité, dans la même écriture. */
    async addDecision(projectId, id, { subject, options }) {
      await writable(projectId);
      let decision;
      await mutate(projectId, id, (m, { stamp, actor, draft }) => {
        const decisionId = newId('dec', { now: now() });
        decision = {
          id: decisionId,
          projectId,
          version: 1,
          rootId: decisionId,
          subject: trimmed(subject),
          options: (options ?? []).map((o) => ({ ...o, id: o.id ?? newId('opt', { now: now() }), label: trimmed(o.label) })),
          sourceMeetingId: m.id,
          status: 'pending',
          createdAt: stamp,
          createdBy: actor,
          updatedAt: stamp,
          updatedBy: actor,
        };
        const check = validateDecision(decision);
        if (!check.valid) throw validationError(check.errors, 'La décision');
        draft.decisions.push(decision);
        return { ...m, decisionIds: [...(m.decisionIds ?? []), decisionId] };
      });
      await log('meeting.update', id, projectId, { newValue: { decisionAdded: decision.id } });
      return decision;
    },
    async close(projectId, id, minutes) {
      await writable(projectId);
      const { after } = await mutate(projectId, id, (m, { stamp }) => ({
        ...m,
        status: 'closed',
        minutes: trimmed(minutes) ?? m.minutes,
        closedAt: stamp,
      }));
      await log('meeting.close', id, projectId, { newValue: { status: after.status } });
      return after;
    },
    async remove(projectId, id) {
      await writable(projectId);
      let removed;
      await repo.transact((draft, { stamp, actor }) => {
        const m = draft.meetings.find((x) => x.id === id && x.projectId === projectId && alive(x));
        if (!m) throw notFound('Comité');
        if (m.status === 'closed') throw validationError({ status: 'Un comité clos ne peut pas être supprimé.' }, 'Le comité');
        Object.assign(m, { deletedAt: stamp, deletedBy: actor });
        removed = m;
      });
      await log('meeting.delete', id, projectId, { oldValue: { title: removed.title } });
    },
  };
}
