/**
 * Service « communications » : création, modification, revue, validation, programmation et diffusion PRÉPARÉE.
 * Règle centrale : aucune diffusion sans validation explicite et sans confirmation ; modifier le contenu validé annule la validation.
 * ProjetFlow n'envoie rien (pas de serveur) : la diffusion enregistre qui, quand, quel canal, quels destinataires et quelle empreinte.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { normalizeText } from '../../core/text.js';
import { paginate } from '../documents/document-search.js';
import {
  CONTENT_FIELDS,
  canTransition,
  fingerprintOf,
  isEditable,
  isLate,
  prepareDelivery,
  DEFAULT_THRESHOLD,
  coverage,
} from './communication-model.js';
import { validateCommunication } from './communication-validators.js';
import { invalid, notFound, rule } from './communication-context.js';

export const EDITABLE_FIELDS = Object.freeze([
  'type',
  'title',
  'description',
  'audience',
  'channel',
  'scheduledAt',
  'ownerId',
  'approverId',
  'content',
  'variables',
  'attachments',
  'linkedEntities',
  'stakeholders',
  'recurrence',
  'notifications',
  'customFields',
  'fromTemplate',
  'fromPlanItem',
]);
const pick = (input = {}) => Object.fromEntries(EDITABLE_FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
const text = (v) => String(v ?? '').trim();
/** Recherche par termes : tous les mots saisis doivent figurer (sans accent ni casse), dans n'importe quel ordre. */
const matchesAll = (terms, haystack) => {
  const normalized = normalizeText(haystack);
  return terms.every((t) => normalized.includes(t));
};
export const DEFAULT_COMM_SETTINGS = Object.freeze({
  id: 'communication',
  stakeholderThreshold: DEFAULT_THRESHOLD,
  lateAlertDays: 0,
  selfValidationReasonRequired: true,
});

export function newCommunicationRecord(input, { id, now, actorId }) {
  return {
    id,
    projectId: input.projectId,
    type: input.type,
    title: input.title,
    description: input.description ?? '',
    audience: input.audience,
    channel: input.channel,
    status: 'draft',
    scheduledAt: input.scheduledAt ?? null,
    sentAt: null,
    ownerId: input.ownerId ?? null,
    approverId: input.approverId ?? null,
    content: input.content ?? '',
    variables: input.variables ?? {},
    attachments: input.attachments ?? [],
    linkedEntities: input.linkedEntities ?? [],
    stakeholders: input.stakeholders ?? [],
    recurrence: input.recurrence ?? null,
    notifications: input.notifications ?? [],
    fromTemplate: input.fromTemplate ?? null,
    fromPlanItem: input.fromPlanItem ?? null,
    validation: null,
    diffusion: null,
    customFields: input.customFields ?? {},
    audit: [],
    createdAt: now,
    createdBy: actorId,
    updatedAt: now,
    updatedBy: actorId,
  };
}

/**
 * @param {object} ctx contexte commun
 * @param {{ repo: object, stakeholderRepo: object, customFields?: object, linkResolvers?: Record<string, (projectId: string) => Promise<string[]>> }} deps
 */
export function createCommunicationService(ctx, { repo, stakeholderRepo, customFields, linkResolvers = {}, decisionsOf = null }) {
  const { auth, me } = ctx;

  async function settings() {
    const { communicationSettings } = await repo.snapshot();
    return { ...DEFAULT_COMM_SETTINGS, ...(communicationSettings.find((s) => s.id === DEFAULT_COMM_SETTINGS.id) ?? {}) };
  }
  async function refs() {
    const [people, snap] = await Promise.all([ctx.resources(), stakeholderRepo.snapshot()]);
    return { resourceIds: new Set(people.map((r) => r.id)), stakeholders: snap.stakeholders };
  }
  const refsFor = (r, projectId) => ({
    resourceIds: r.resourceIds,
    stakeholderIds: new Set(r.stakeholders.filter((s) => s.projectId === projectId && !s.deletedAt).map((s) => s.id)),
  });
  async function load(id) {
    const { communications } = await repo.snapshot();
    const found = communications.find((c) => c.id === id);
    if (!found) throw notFound('Communication');
    try {
      await ctx.project(found.projectId);
    } catch {
      throw notFound('Communication');
    }
    return ctx.clone(found);
  }
  const display = (c) => ({ ...c, late: isLate(c, ctx.today()) });

  /** Une personne rattachée à un compte ne peut être représentée que par ce compte (ou un Administrateur). */
  async function assertMayAct(resourceId, what) {
    const who = me();
    if (who.role === 'admin' || !resourceId) return;
    const person = (await ctx.resources()).find((r) => r.id === resourceId);
    if (person?.accountLogin && person.accountLogin !== who.login)
      throw new AppError('E_FORBIDDEN', `Seul ${what} désigné (ou un Administrateur) peut effectuer cette action.`);
  }
  async function isAuthor(comm) {
    const mine = await ctx.myResource();
    return comm.createdBy === me().id || (mine && comm.ownerId === mine.id);
  }
  async function checkLinks(projectId, links) {
    for (const link of links ?? []) {
      const resolve = linkResolvers[link.type];
      if (!resolve) continue;
      if (!(await resolve(projectId)).some((o) => o.id === link.id))
        throw invalid({ linkedEntities: 'Un objet lié est introuvable dans ce projet.' });
    }
  }

  const service = {
    async list(criteria = {}, { page = 1, size = 20 } = {}) {
      const f = criteria.filters ?? {};
      const { communications } = await repo.snapshot();
      const [projects, people, snap] = await Promise.all([ctx.visibleProjects(), ctx.resources(), stakeholderRepo.snapshot()]);
      const today = ctx.today();
      const terms = normalizeText(criteria.text ?? '')
        .split(/\s+/)
        .filter(Boolean);
      const has = (list, v) => !list?.length || list.includes(v);
      let items = communications
        .filter((c) => projects.has(c.projectId))
        .filter(
          (c) =>
            has(f.projectIds, c.projectId) &&
            has(f.types, c.type) &&
            has(f.statuses, c.status) &&
            has(f.channels, c.channel) &&
            has(f.audiences, c.audience) &&
            (!f.ownerId || c.ownerId === f.ownerId) &&
            (!f.stakeholderId || (c.stakeholders ?? []).includes(f.stakeholderId)) &&
            (!f.from || (c.scheduledAt ?? '') >= f.from) &&
            (!f.to || (c.scheduledAt ?? '9999') <= `${f.to}T23:59:59Z`) &&
            (!f.late || isLate(c, today)) &&
            (f.includeArchived || c.status !== 'archived') &&
            (!terms.length || matchesAll(terms, `${c.title} ${c.description} ${c.content}`)),
        )
        .map(display);
      const dir = criteria.sort?.direction === 'asc' ? 1 : -1;
      const key = criteria.sort?.key ?? 'updatedAt';
      items = items.sort((a, b) => dir * String(a[key] ?? '').localeCompare(String(b[key] ?? '')) || (a.id < b.id ? -1 : 1));
      return {
        ...paginate(items, { page, size }),
        projects: Object.fromEntries([...projects].map(([id, p]) => [id, { code: p.code, name: p.name }])),
        people: Object.fromEntries(people.map((r) => [r.id, r.displayName])),
        stakeholders: Object.fromEntries(snap.stakeholders.map((s) => [s.id, s.name])),
      };
    },
    get: (id) => load(id).then(display),
    history: (id) => load(id).then((c) => c.audit ?? []),
    settings,

    async create(input) {
      auth.assertCan('communication.create');
      const p = await ctx.project(input.projectId);
      const [r, mine] = await Promise.all([refs(), ctx.myResource()]);
      const base = pick(input);
      for (const k of ['title', 'description', 'content']) if (typeof base[k] === 'string') base[k] = base[k].trim();
      if (!base.ownerId && mine) base.ownerId = mine.id;
      if (customFields) base.customFields = await customFields.prepare('communication', base.customFields, { entityValues: base });
      await checkLinks(p.id, base.linkedEntities);
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          const record = newCommunicationRecord(
            { ...base, projectId: p.id },
            { id: newId('com', { now: ctx.now() }), now: stamp, actorId: actor },
          );
          const { valid, errors } = validateCommunication(record, refsFor(r, p.id));
          if (!valid) throw invalid(errors, 'La communication contient des erreurs : ');
          record.audit = [{ at: stamp, actorId: actor, action: 'communication.create' }];
          draft.communications.push(record);
          created = record;
        },
        { permission: 'communication.create' },
      );
      await ctx.log('communication.create', created, { newValue: { title: created.title, type: created.type, channel: created.channel } });
      return display(created);
    },

    /** Modification : un contenu validé ou programmé qui change repasse en brouillon (la validation est annulée). */
    async update(id, patch) {
      auth.assertCan('communication.update');
      const current = await load(id);
      if (!isEditable(current.status)) throw rule('Une communication envoyée ou archivée n’est plus modifiable.');
      const changes = pick(patch);
      delete changes.fromTemplate;
      delete changes.fromPlanItem;
      for (const k of ['title', 'description', 'content']) if (typeof changes[k] === 'string') changes[k] = changes[k].trim();
      if (customFields && changes.customFields !== undefined)
        changes.customFields = await customFields.prepare('communication', changes.customFields, {
          entityValues: { ...current, ...changes },
          previous: current.customFields,
        });
      await checkLinks(current.projectId, changes.linkedEntities);
      const r = await refs();
      let invalidated = false;
      const { after } = await ctx.mutate(
        repo,
        'communications',
        id,
        (comm) => {
          const next = { ...comm, ...changes };
          const touched = CONTENT_FIELDS.some((k) => k in changes && JSON.stringify(changes[k]) !== JSON.stringify(comm[k]));
          if (touched && ['in_review', 'validated', 'scheduled'].includes(comm.status)) {
            next.status = 'draft';
            next.validation = null;
            invalidated = true;
          }
          const { valid, errors } = validateCommunication(next, refsFor(r, comm.projectId));
          if (!valid) throw invalid(errors, 'La communication contient des erreurs : ');
          return next;
        },
        { permission: 'communication.update', action: 'communication.update', reason: undefined },
      );
      await ctx.log('communication.update', after, { newValue: { fields: Object.keys(changes), validationCancelled: invalidated } });
      return display(after);
    },

    /** Demande de validation : exige un validateur désigné et un contenu complet. */
    async submit(id) {
      auth.assertCan('communication.update');
      const current = await load(id);
      if (current.status !== 'draft') throw rule('Seul un brouillon peut être soumis à validation.');
      if (!current.approverId) throw invalid({ approverId: 'Désignez un validateur avant de demander la validation.' });
      if (!text(current.content)) throw invalid({ content: 'Le message est vide : rédigez-le avant de demander la validation.' });
      const { after } = await ctx.mutate(repo, 'communications', id, (c) => ({ ...c, status: 'in_review' }), {
        permission: 'communication.update',
        action: 'communication.submit',
      });
      await ctx.log('communication.submit', after, {});
      await ctx.notify('communication.validation.requested', after.projectId, `Communication à valider : « ${after.title} ».`, [
        after.approverId,
      ]);
      return display(after);
    },

    /** Décision du validateur (signature simple : empreinte du contenu validé). L'auteur ne valide pas lui-même (sauf Administrateur, avec motif). */
    async validate(id, { decision, comment = '' } = {}) {
      auth.assertCan('communication.validate');
      if (!['approved', 'rejected'].includes(decision)) throw invalid({ decision: 'Décision attendue : approuvée ou refusée.' });
      const current = await load(id);
      if (current.status !== 'in_review') throw rule('Seule une communication en revue peut être validée ou refusée.');
      await assertMayAct(current.approverId, 'le validateur');
      const who = me();
      const cfg = await settings();
      let waiver = false;
      if (decision === 'approved' && (await isAuthor(current))) {
        if (who.role !== 'admin') throw new AppError('E_FORBIDDEN', 'L’auteur d’une communication ne peut pas la valider lui-même.');
        if (cfg.selfValidationReasonRequired && !text(comment))
          throw invalid({ comment: 'Un motif est obligatoire pour valider sa propre communication.' });
        waiver = true;
      }
      if (decision === 'rejected' && !text(comment))
        throw invalid({ comment: 'Un commentaire est obligatoire pour refuser ou demander des compléments.' });
      const fingerprint = await fingerprintOf(current);
      const { after } = await ctx.mutate(
        repo,
        'communications',
        id,
        (c, { stamp }) => ({
          ...c,
          status: decision === 'approved' ? 'validated' : 'draft',
          validation: { decision, byId: who.id, at: stamp, comment: text(comment), fingerprint, waiver },
        }),
        {
          permission: 'communication.validate',
          action: decision === 'approved' ? 'communication.validate' : 'communication.reject',
          reason: text(comment) || undefined,
        },
      );
      await ctx.log(decision === 'approved' ? 'communication.validate' : 'communication.reject', after, {
        reason: text(comment) || undefined,
        newValue: { waiver },
      });
      await ctx.notify(
        'communication.validated',
        after.projectId,
        `Communication ${decision === 'approved' ? 'validée' : 'refusée'} : « ${after.title} ».`,
        [after.ownerId],
      );
      return display(after);
    },

    async schedule(id, { scheduledAt } = {}) {
      auth.assertCan('communication.update');
      const current = await load(id);
      if (!canTransition(current.status, 'scheduled') && current.status !== 'scheduled')
        throw rule('Seule une communication validée peut être programmée.');
      const { after } = await ctx.mutate(
        repo,
        'communications',
        id,
        (c) => {
          const next = { ...c, scheduledAt, status: 'scheduled' };
          const { valid, errors } = validateCommunication(next, {});
          if (!valid || !scheduledAt)
            throw invalid({ scheduledAt: errors.scheduledAt ?? 'La date de diffusion est obligatoire pour programmer.' });
          return next;
        },
        { permission: 'communication.update', action: 'communication.schedule' },
      );
      await ctx.log('communication.schedule', after, { newValue: { scheduledAt } });
      return display(after);
    },
    async unschedule(id) {
      auth.assertCan('communication.update');
      const current = await load(id);
      if (current.status !== 'scheduled') throw rule('Cette communication n’est pas programmée.');
      const { after } = await ctx.mutate(repo, 'communications', id, (c) => ({ ...c, status: 'validated' }), {
        permission: 'communication.update',
        action: 'communication.unschedule',
      });
      await ctx.log('communication.unschedule', after, {});
      return display(after);
    },

    /**
     * Enregistre la diffusion PRÉPARÉE après confirmation explicite. L'empreinte du contenu doit être celle qui a été validée.
     * @returns {{ communication: object, delivery: object }} `delivery` : lien de messagerie ou texte à copier (rien n'est envoyé)
     */
    async send(id, { confirm, note = '' } = {}) {
      auth.assertCan('communication.send');
      if (confirm !== true) throw rule('La diffusion doit être confirmée explicitement.', 'confirm');
      const current = await load(id);
      if (!['validated', 'scheduled'].includes(current.status)) throw rule('Une communication ne peut être diffusée qu’après validation.');
      if (!current.validation || current.validation.decision !== 'approved')
        throw rule('Cette communication n’a pas de validation valide.');
      if (current.validation.fingerprint !== (await fingerprintOf(current)))
        throw rule('Le contenu a changé depuis la validation : demandez une nouvelle validation.');
      const { stakeholders } = await stakeholderRepo.snapshot();
      const chosen = stakeholders.filter((s) => (current.stakeholders ?? []).includes(s.id) && !s.deletedAt);
      const delivery = prepareDelivery(
        current,
        chosen.map((s) => s.contactReference),
      );
      const who = me();
      const { after } = await ctx.mutate(
        repo,
        'communications',
        id,
        (c, { stamp }) => ({
          ...c,
          status: 'sent',
          sentAt: stamp,
          diffusion: {
            byId: who.id,
            at: stamp,
            mode: delivery.mode,
            recipients: chosen.map((s) => s.id),
            fingerprint: c.validation.fingerprint,
            note: text(note),
            simulated: true,
          },
        }),
        { permission: 'communication.send', action: 'communication.send', reason: text(note) || undefined },
      );
      await ctx.log('communication.send', after, { newValue: { mode: delivery.mode, recipients: chosen.length, simulated: true } });
      await ctx.notify('communication.sent', after.projectId, `Diffusion enregistrée : « ${after.title} ».`, [after.ownerId]);
      return { communication: display(after), delivery };
    },

    async archive(id) {
      auth.assertCan('communication.update');
      const current = await load(id);
      if (current.status !== 'sent') throw rule('Seule une communication envoyée peut être archivée.');
      const { after } = await ctx.mutate(repo, 'communications', id, (c) => ({ ...c, status: 'archived' }), {
        permission: 'communication.update',
        action: 'communication.archive',
      });
      await ctx.log('communication.archive', after, {});
      return display(after);
    },

    /** Lie un objet (document, décision, risque, jalon, réunion) ; l'objet doit exister dans le projet. */
    async link(id, link) {
      auth.assertCan('communication.update');
      const current = await load(id);
      if (!isEditable(current.status)) throw rule('Une communication envoyée ou archivée n’est plus modifiable.');
      await checkLinks(current.projectId, [link]);
      const { after } = await ctx.mutate(
        repo,
        'communications',
        id,
        (c) => {
          const list = [...(c.linkedEntities ?? []), { type: link.type, id: link.id }];
          const { valid, errors } = validateCommunication({ ...c, linkedEntities: list }, {});
          if (!valid) throw invalid(errors);
          return { ...c, linkedEntities: list };
        },
        { permission: 'communication.update', action: 'communication.link' },
      );
      await ctx.log('communication.link', after, { newValue: link });
      return display(after);
    },
    async unlink(id, link) {
      auth.assertCan('communication.update');
      const { after } = await ctx.mutate(
        repo,
        'communications',
        id,
        (c) => ({ ...c, linkedEntities: (c.linkedEntities ?? []).filter((l) => !(l.type === link.type && l.id === link.id)) }),
        { permission: 'communication.update', action: 'communication.link' },
      );
      return display(after);
    },
    /** Objets du projet que l'on peut lier (risques, décisions, jalons, documents, réunions) : sélecteur de liens. */
    async candidates(projectId) {
      await ctx.project(projectId);
      const out = [];
      for (const [type, resolve] of Object.entries(linkResolvers))
        for (const o of await resolve(projectId)) out.push({ type, id: o.id, label: o.label });
      return out;
    },
    /** Communications liées à un objet du projet (navigation croisée). */
    async forEntity(type, entityId) {
      const { communications } = await repo.snapshot();
      const projects = await ctx.visibleProjects();
      return communications
        .filter((c) => projects.has(c.projectId) && (c.linkedEntities ?? []).some((l) => l.type === type && l.id === entityId))
        .map(display);
    },

    /** Indicateurs du plan : prévues, réalisées, en retard, en attente de validation (d'un projet ou de tous les projets visibles). */
    async indicators(projectId = null) {
      const { communications } = await repo.snapshot();
      const projects = await ctx.visibleProjects();
      const mine = communications.filter(
        (c) => projects.has(c.projectId) && (!projectId || c.projectId === projectId) && c.status !== 'archived',
      );
      const today = ctx.today();
      const count = (fn) => mine.filter(fn).length;
      return {
        planned: count((c) => ['draft', 'in_review', 'validated', 'scheduled'].includes(c.status)),
        done: count((c) => c.status === 'sent'),
        late: count((c) => isLate(c, today)),
        awaitingValidation: count((c) => c.status === 'in_review'),
        total: mine.length,
      };
    },

    /** Couverture de la communication (parties prenantes informées dans leur fréquence) d'un projet ou de tous les projets visibles. */
    async coverage(projectId = null) {
      const [{ communications }, { stakeholders }, projects] = await Promise.all([
        repo.snapshot(),
        stakeholderRepo.snapshot(),
        ctx.visibleProjects(),
      ]);
      const visible = me().role !== 'user' ? stakeholders : stakeholders.filter((s) => !s.confidential);
      return coverage(
        visible.filter((s) => projects.has(s.projectId) && (!projectId || s.projectId === projectId)),
        communications.filter((c) => projects.has(c.projectId) && (!projectId || c.projectId === projectId)),
        ctx.today(),
      );
    },
    /** Décisions prises (approuvées ou rejetées) qu'aucune communication ne mentionne encore : « à communiquer ». */
    async decisionsToCommunicate(projectId = null) {
      if (!decisionsOf) return [];
      const [{ communications }, projects] = await Promise.all([repo.snapshot(), ctx.visibleProjects()]);
      const covered = new Set(
        communications.flatMap((c) => (c.linkedEntities ?? []).filter((l) => l.type === 'decision').map((l) => l.id)),
      );
      const out = [];
      for (const id of projectId ? [projectId] : [...projects.keys()]) {
        if (!projects.has(id)) continue;
        for (const d of await decisionsOf(id))
          if (['approved', 'rejected'].includes(d.status) && !covered.has(d.id)) out.push({ ...d, projectId: id });
      }
      return out;
    },

    async saveSettings(patch) {
      auth.assertCan('communication.settings');
      const before = await settings();
      const next = { ...before, ...patch, id: DEFAULT_COMM_SETTINGS.id };
      const errors = {};
      if (!Number.isInteger(next.stakeholderThreshold) || next.stakeholderThreshold < 2 || next.stakeholderThreshold > 5)
        errors.stakeholderThreshold = 'Le seuil de la matrice est un entier de 2 à 5.';
      if (!Number.isInteger(next.lateAlertDays) || next.lateAlertDays < 0 || next.lateAlertDays > 90)
        errors.lateAlertDays = 'Le délai d’alerte de retard est de 0 à 90 jours.';
      if (typeof next.selfValidationReasonRequired !== 'boolean') errors.selfValidationReasonRequired = 'Valeur oui / non attendue.';
      if (Object.keys(errors).length) throw invalid(errors, 'Réglages invalides : ');
      await repo.transact(
        (draft) => {
          draft.communicationSettings = [{ ...next }];
        },
        { permission: 'communication.settings' },
      );
      await ctx.audit.record({
        action: 'communication.settings.update',
        actorId: me().id,
        objectType: 'settings',
        objectId: 'communication',
        oldValue: before,
        newValue: next,
      });
      return next;
    },

    /** Données de référence pour les formulaires : projets visibles, personnes, parties prenantes, réglages. */
    async directory() {
      const [projects, people, cfg, mine, snap] = await Promise.all([
        ctx.visibleProjects(),
        ctx.resources(),
        settings(),
        ctx.myResource(),
        stakeholderRepo.snapshot(),
      ]);
      return {
        projects: [...projects.values()].map((p) => ({ id: p.id, code: p.code, name: p.name })),
        people: people.map((r) => ({ id: r.id, displayName: r.displayName, accountLogin: r.accountLogin ?? null })),
        settings: cfg,
        me: { ...me(), resourceId: mine?.id ?? null },
        stakeholders: snap.stakeholders
          .filter((s) => !s.deletedAt && projects.has(s.projectId))
          .map((s) => ({ id: s.id, projectId: s.projectId, name: s.name })),
      };
    },
  };
  return service;
}
