/**
 * Service « documents » : création, consultation, modification des brouillons, verrou, commentaires, archivage, suppression
 * logique, confidentialité, actions groupées, export et réglages. Chaque action : droit → validation → écriture → journal.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { csvCell } from '../projects/project-export.js';
import {
  canAccessDocument,
  CONFIDENTIALITY_LEVELS,
  DEFAULT_DOCUMENT_SETTINGS,
  DOC_STATUSES,
  LIMITS,
  expiresSoon,
  isDeleted,
  labelOf,
  newDocumentRecord,
} from './document-model.js';
import { searchDocuments, paginate } from './document-search.js';
import { validateDocument } from './document-validator.js';
import { invalid, rule, notFound } from './document-context.js';

/** Champs saisissables par l'utilisateur (le reste — statut, versions, revues, verrou — n'est modifié que par les services). */
export const EDITABLE_FIELDS = Object.freeze([
  'title',
  'description',
  'type',
  'category',
  'phase',
  'language',
  'reference',
  'authorId',
  'contributors',
  'reviewers',
  'validatorId',
  'ownerId',
  'diffuserId',
  'expiresAt',
  'retentionYears',
  'tags',
  'keywords',
  'confidentiality',
  'sourceType',
  'sourceUrl',
  'sourcePath',
  'fromTemplate',
  'oneDriveItemId',
  'fileName',
  'fileSize',
  'mimeType',
  'checksum',
  'indexedText',
  'customFields',
  'code',
]);
const pick = (input = {}) => Object.fromEntries(EDITABLE_FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
const cleanList = (list) => [...new Set((list ?? []).map((t) => String(t).trim()).filter(Boolean))];
const clean = (input) => {
  const out = pick(input);
  for (const key of ['title', 'description', 'reference', 'code']) if (typeof out[key] === 'string') out[key] = out[key].trim();
  for (const key of ['tags', 'keywords']) if (out[key]) out[key] = cleanList(out[key]);
  for (const key of ['contributors', 'reviewers']) if (out[key]) out[key] = [...new Set(out[key])];
  return out;
};
const reasonOf = (reason, what = 'Le motif') => {
  const text = String(reason ?? '').trim();
  if (!text) throw invalid({ reason: `${what} est obligatoire.` }, '');
  return text;
};

/** Marque d'ordre des octets UTF-8 : Excel (français) reconnaît ainsi l'encodage. */
const BOM = String.fromCharCode(0xfeff);

const CSV_COLUMNS = [
  ['Code', (d) => d.code],
  ['Titre', (d) => d.title],
  ['Type', (d, c) => c.type(d.type)],
  ['Catégorie', (d, c) => c.category(d.category)],
  ['Phase', (d) => d.phase],
  ['Statut', (d) => labelOf(DOC_STATUSES, d.displayStatus ?? d.status)],
  ['Version', (d) => d.version],
  ['Projet', (d, c) => c.project(d.projectId)],
  ['Auteur', (d, c) => c.person(d.authorId)],
  ['Responsable', (d, c) => c.person(d.ownerId)],
  ['Validateur', (d, c) => c.person(d.validatorId)],
  ['Relecteurs', (d, c) => (d.reviewers ?? []).map(c.person).join(', ')],
  ['Confidentialité', (d) => labelOf(CONFIDENTIALITY_LEVELS, d.confidentiality)],
  ['Créé le', (d) => d.createdAt],
  ['Modifié le', (d) => d.updatedAt],
  ['Publié le', (d) => d.publishedAt],
  ['Expire le', (d) => d.expiresAt],
  ['Tags', (d) => (d.tags ?? []).join(', ')],
  ['Mots-clés', (d) => (d.keywords ?? []).join(', ')],
  ['Source', (d) => d.sourceUrl ?? ''],
  ['Fichier', (d) => d.fileName],
  ['Taille (octets)', (d) => d.fileSize],
  ['Empreinte', (d) => d.checksum],
];

export function createDocumentService(ctx) {
  const { repo, auth, me, settings, project, customFields } = ctx;

  async function referenceData(projectId) {
    const [people, cfg] = await Promise.all([ctx.resources(), settings()]);
    return {
      resourceIds: new Set(people.map((p) => p.id)),
      typeCodes: new Set(cfg.types.map((t) => t.code)),
      categoryCodes: new Set(cfg.categories.map((c) => c.code)),
      projectId,
    };
  }
  const assertEditable = (doc, who, now) => {
    if (doc.status !== 'draft') throw rule('Seul un brouillon peut être modifié : créez une nouvelle version d’un document publié.');
    if (doc.lock && doc.lock.expiresAt > now && doc.lock.byId !== who.id)
      throw new AppError('E_LOCKED', `Ce document est en cours d’édition par ${doc.lock.byLabel}.`);
  };
  const nextCode = (documents, p) => {
    const sequence = documents.filter((d) => d.projectId === p.id).length + 1;
    return `${p.code}-DOC-${String(sequence).padStart(3, '0')}`;
  };

  async function visibleDocuments({ includeDeleted = false } = {}) {
    const { documents } = await repo.snapshot();
    const [projects, mine] = await Promise.all([ctx.visibleProjects(), ctx.myResource()]);
    const role = me().role;
    return documents
      .filter(
        (d) =>
          projects.has(d.projectId) &&
          (!isDeleted(d) || (includeDeleted && role === 'admin')) &&
          canAccessDocument(d, { role, resourceId: mine?.id ?? null }),
      )
      .map(ctx.display);
  }

  const service = {
    /** Liste filtrée, triée, paginée (le critère `text` active la pertinence). */
    async list(criteria = {}, { page = 1, size = 20 } = {}) {
      const filters = criteria.filters ?? {};
      const all = await visibleDocuments({ includeDeleted: Boolean(filters.includeDeleted) });
      const { items } = searchDocuments(all, { ...criteria, filters }, { today: ctx.today() });
      const [projects, people] = await Promise.all([ctx.visibleProjects(), ctx.resources()]);
      return {
        ...paginate(items, { page, size }),
        projects: Object.fromEntries([...projects].map(([id, p]) => [id, { code: p.code, name: p.name }])),
        people: Object.fromEntries(people.map((r) => [r.id, r.displayName])),
      };
    },
    get: (id) => ctx.load(id).then(ctx.display),
    /** Ouverture d'une fiche : journal de consultation LOCAL au poste si activé (aucune écriture OneDrive). */
    async consult(id) {
      const doc = await ctx.load(id);
      if ((await settings()).consultationLog) await ctx.log('document.consult', doc);
      return ctx.display(doc);
    },

    async create(input) {
      auth.assertCan('documents.create');
      const p = await project(input.projectId);
      const [ref, mine] = await Promise.all([referenceData(p.id), ctx.myResource()]);
      const base = clean(input);
      if (!base.authorId && mine) base.authorId = mine.id;
      if (customFields) base.customFields = await customFields.prepare('document', base.customFields, { entityValues: base });
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          const mineDocs = draft.documents.filter((d) => d.projectId === p.id);
          const record = newDocumentRecord(
            { ...base, projectId: p.id, status: 'draft' },
            { id: newId('doc', { now: ctx.now() }), now: stamp, actorId: actor, code: base.code || nextCode(draft.documents, p) },
          );
          const { errors, valid } = validateDocument(record, { ...ref, otherCodes: mineDocs.map((d) => d.code).filter(Boolean) });
          if (!valid) throw invalid(errors);
          record.audit = [{ at: stamp, actorId: actor, action: 'document.create' }];
          draft.documents.push(record);
          created = record;
        },
        { permission: 'documents.create' },
      );
      await ctx.log('document.create', created, {
        newValue: { code: created.code, title: created.title, type: created.type, confidentiality: created.confidentiality },
      });
      return ctx.display(created);
    },

    /** Modification d'un BROUILLON (verrou d'un autre éditeur respecté). */
    async update(id, patch) {
      auth.assertCan('documents.update');
      const current = await ctx.load(id);
      const ref = await referenceData(current.projectId);
      const who = me();
      const changes = clean(patch);
      delete changes.confidentiality; // réservé à setConfidentiality (droit dédié, journalisé)
      if (customFields && changes.customFields !== undefined)
        changes.customFields = await customFields.prepare('document', changes.customFields, {
          entityValues: { ...current, ...changes },
          previous: current.customFields,
        });
      const { before, after } = await ctx.mutate(
        id,
        (doc, { stamp, documents }) => {
          assertEditable(doc, who, stamp);
          // L'enregistrement termine l'édition : le verrou de son détenteur est levé.
          const next = { ...doc, ...changes, lock: doc.lock?.byId === who.id ? null : doc.lock };
          const others = documents
            .filter((d) => d.projectId === doc.projectId && d.id !== doc.id)
            .map((d) => d.code)
            .filter(Boolean);
          const { errors, valid } = validateDocument(next, { ...ref, otherCodes: others });
          if (!valid) throw invalid(errors);
          return next;
        },
        { permission: 'documents.update', action: 'document.update' },
      );
      await ctx.log('document.update', after, { oldValue: pickChanged(before, changes), newValue: pickChanged(after, changes) });
      return ctx.display(after);
    },

    /** Verrouillage d'édition : bail (durée paramétrable), repris automatiquement s'il a expiré. */
    async lock(id) {
      auth.assertCan('documents.update');
      await ctx.load(id);
      const cfg = await settings();
      const who = me();
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp }) => {
          if (doc.status !== 'draft') throw rule('Seul un brouillon peut être verrouillé pour édition.');
          if (doc.lock && doc.lock.expiresAt > stamp && doc.lock.byId !== who.id)
            throw new AppError('E_LOCKED', `Ce document est en cours d’édition par ${doc.lock.byLabel}.`);
          const expires = new Date(new Date(stamp).getTime() + cfg.lockMinutes * 60_000).toISOString();
          return { ...doc, lock: { byId: who.id, byLabel: who.login ?? who.id, at: stamp, expiresAt: expires } };
        },
        { permission: 'documents.update', action: 'document.lock' },
      );
      await ctx.log('document.lock', after);
      return ctx.display(after);
    },
    async unlock(id, { force = false } = {}) {
      auth.assertCan('documents.update');
      await ctx.load(id);
      const who = me();
      const { after } = await ctx.mutate(
        id,
        (doc) => {
          if (!doc.lock) return doc;
          const holder = doc.lock.byId === who.id;
          if (!holder && !(force && who.role === 'admin'))
            throw new AppError('E_FORBIDDEN', 'Seul le détenteur du verrou ou un Administrateur peut le lever.');
          return { ...doc, lock: null };
        },
        { permission: 'documents.update', action: 'document.unlock' },
      );
      await ctx.log('document.unlock', after, { reason: force ? 'forcé' : undefined });
      return ctx.display(after);
    },

    async addComment(id, { text, parentId = null } = {}) {
      auth.assertCan('documents.comment');
      const body = String(text ?? '').trim();
      if (!body) throw invalid({ text: 'Le commentaire ne peut pas être vide.' }, '');
      if (body.length > 4000) throw invalid({ text: 'Le commentaire ne doit pas dépasser 4 000 caractères.' }, '');
      await ctx.load(id);
      const who = me();
      const mine = await ctx.myResource();
      const authorLabel = mine?.displayName ?? who.login ?? 'Anonyme';
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp }) => {
          if (isDeleted(doc)) throw notFound();
          if ((doc.comments ?? []).length >= LIMITS.comments) throw rule(`Limite de ${LIMITS.comments} commentaires atteinte.`);
          if (parentId && !doc.comments.some((c) => c.id === parentId))
            throw invalid({ parentId: 'Le commentaire parent est introuvable.' }, '');
          const comment = {
            id: newId('cmt', { now: ctx.now() }),
            authorId: who.id,
            authorLabel,
            at: stamp,
            text: body,
            parentId,
            version: doc.version,
          };
          return { ...doc, comments: [...doc.comments, comment] };
        },
        { permission: 'documents.comment' },
      );
      await ctx.log('document.comment', after, { newValue: { length: body.length, reply: Boolean(parentId) } });
      return ctx.display(after);
    },

    async setConfidentiality(id, level, reason) {
      auth.assertCan('documents.confidentiality');
      if (!CONFIDENTIALITY_LEVELS.some((l) => l.code === level))
        throw invalid({ confidentiality: 'Niveau de confidentialité inconnu.' }, '');
      const why = reasonOf(reason);
      await ctx.load(id);
      const { before, after } = await ctx.mutate(
        id,
        (doc) => {
          if (isDeleted(doc)) throw notFound();
          return { ...doc, confidentiality: level };
        },
        { permission: 'documents.confidentiality', action: 'document.confidentiality', reason: why },
      );
      await ctx.log('document.confidentiality', after, {
        reason: why,
        oldValue: { confidentiality: before.confidentiality },
        newValue: { confidentiality: level },
      });
      return ctx.display(after);
    },

    /** Attribution d'un responsable à plusieurs documents ; les échecs sont rapportés un par un. */
    async assignOwner(ids, ownerId) {
      auth.assertCan('documents.update');
      const ref = await referenceData(null);
      if (!ref.resourceIds.has(ownerId)) throw invalid({ ownerId: 'Personne introuvable.' }, '');
      return each(ids, async (id) => {
        await ctx.load(id);
        const { before, after } = await ctx.mutate(
          id,
          (doc) =>
            isDeleted(doc)
              ? (() => {
                  throw notFound();
                })()
              : { ...doc, ownerId },
          { permission: 'documents.update', action: 'document.assign' },
        );
        await ctx.log('document.assign', after, { oldValue: { ownerId: before.ownerId }, newValue: { ownerId } });
      });
    },

    async markObsolete(id, reason) {
      auth.assertCan('documents.publish');
      const why = reasonOf(reason);
      await ctx.load(id);
      const { after } = await ctx.mutate(
        id,
        (doc) => {
          if (doc.status !== 'published') throw rule('Seul un document publié peut devenir obsolète.');
          return { ...doc, status: 'obsolete' };
        },
        { permission: 'documents.publish', action: 'document.obsolete', reason: why },
      );
      await ctx.log('document.obsolete', after, { reason: why });
      return ctx.display(after);
    },

    async archive(id, reason) {
      auth.assertCan('documents.update');
      const why = reasonOf(reason);
      await ctx.load(id);
      const { before, after } = await ctx.mutate(
        id,
        (doc, { stamp }) => {
          if (isDeleted(doc) || doc.status === 'archived') throw rule('Ce document est déjà archivé ou supprimé.');
          return { ...doc, status: 'archived', statusBeforeArchive: doc.status, archivedAt: stamp, lock: null };
        },
        { permission: 'documents.update', action: 'document.archive', reason: why },
      );
      await ctx.log('document.archive', after, { reason: why, oldValue: { status: before.status }, newValue: { status: 'archived' } });
      return ctx.display(after);
    },
    async unarchive(id) {
      auth.assertCan('documents.update');
      await ctx.load(id);
      const { after } = await ctx.mutate(
        id,
        (doc) => {
          if (doc.status !== 'archived') throw rule('Ce document n’est pas archivé.');
          const { statusBeforeArchive, archivedAt: _a, ...rest } = doc;
          return { ...rest, status: statusBeforeArchive ?? 'draft' };
        },
        { permission: 'documents.update', action: 'document.unarchive' },
      );
      await ctx.log('document.unarchive', after);
      return ctx.display(after);
    },

    /** Suppression LOGIQUE (Administrateur) : le document et son historique restent dans le fichier. */
    async remove(id, reason) {
      auth.assertCan('documents.delete');
      const why = reasonOf(reason);
      await ctx.load(id);
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp, actor }) => {
          if (isDeleted(doc)) throw rule('Ce document est déjà supprimé.');
          return {
            ...doc,
            status: 'deleted',
            statusBeforeDelete: doc.status,
            deletedAt: stamp,
            deletedBy: actor,
            deletionReason: why,
            lock: null,
          };
        },
        { permission: 'documents.delete', action: 'document.delete', reason: why },
      );
      await ctx.log('document.delete', after, { reason: why });
      return ctx.display(after);
    },
    async restoreDeleted(id) {
      auth.assertCan('documents.delete');
      await ctx.load(id);
      const { after } = await ctx.mutate(
        id,
        (doc) => {
          if (!isDeleted(doc)) throw rule('Ce document n’est pas supprimé.');
          const { statusBeforeDelete, deletedAt: _d, deletedBy: _b, deletionReason: _r, ...rest } = doc;
          return { ...rest, status: statusBeforeDelete ?? 'draft' };
        },
        { permission: 'documents.delete', action: 'document.undelete' },
      );
      await ctx.log('document.undelete', after);
      return ctx.display(after);
    },

    /** Changement de statut par lot : seules les transitions sûres (archiver, désarchiver, obsolète) sont acceptées. */
    async bulkSetStatus(ids, status, { reason } = {}) {
      const actions = {
        archived: (id) => service.archive(id, reason),
        draft: (id) => service.unarchive(id),
        obsolete: (id) => service.markObsolete(id, reason),
      };
      return each(ids, async (id) => {
        if (!actions[status]) throw rule('Transition non autorisée par lot (archiver, désarchiver ou rendre obsolète).');
        await actions[status](id);
      });
    },

    /** Export des métadonnées (CSV Excel français ou JSON) des documents autorisés, journalisé. */
    async exportMetadata(format, criteria = {}) {
      if (!['csv', 'json'].includes(format)) throw invalid({ format: 'Format d’export inconnu (csv ou json).' }, '');
      const [all, projects, people] = await Promise.all([visibleDocuments(), ctx.visibleProjects(), ctx.resources()]);
      const { items } = searchDocuments(all, { ...criteria, filters: criteria.filters ?? {} }, { today: ctx.today() });
      const cfg = await settings();
      const names = new Map(people.map((r) => [r.id, r.displayName]));
      const c = {
        type: (code) => labelOf(cfg.types, code),
        category: (code) => (code ? labelOf(cfg.categories, code) : ''),
        project: (id) => projects.get(id)?.name ?? id,
        person: (id) => (id ? (names.get(id) ?? id) : ''),
      };
      const date = ctx.today();
      const out =
        format === 'csv'
          ? {
              filename: `documents-${date}.csv`,
              mime: 'text/csv;charset=utf-8',
              text: `${BOM}${[CSV_COLUMNS.map(([h]) => csvCell(h)).join(';'), ...items.map((d) => CSV_COLUMNS.map(([, get], i) => csvCell(get(d, c), { numeric: i === 21 })).join(';'))].join('\r\n')}\r\n`,
            }
          : {
              filename: `documents-${date}.json`,
              mime: 'application/json;charset=utf-8',
              text: `${JSON.stringify({ exportedAt: ctx.stamp(), count: items.length, documents: items.map(({ indexedText: _t, ...d }) => d) }, null, 2)}\n`,
            };
      await ctx.audit.record({
        action: 'document.export',
        actorId: me().id,
        objectType: 'document',
        objectId: 'export',
        newValue: { format, count: items.length },
      });
      return { ...out, count: items.length };
    },

    /** Données de référence pour les écrans (projets visibles, personnes, réglages, champs personnalisés, identité). */
    async directory() {
      const [projects, people, cfg, mine, defs] = await Promise.all([
        ctx.visibleProjects(),
        ctx.resources(),
        settings(),
        ctx.myResource(),
        customFields ? customFields.list({ entity: 'document' }).catch(() => []) : [],
      ]);
      return {
        projects: [...projects.values()].map((p) => ({ id: p.id, code: p.code, name: p.name })),
        people: people.map((r) => ({ id: r.id, displayName: r.displayName, accountLogin: r.accountLogin ?? null })),
        settings: cfg,
        customFields: defs.filter((d) => d.active !== false),
        me: { ...me(), resourceId: mine?.id ?? null },
      };
    },
    /** Documents validés ou publiés dont l'expiration approche (délai des réglages) ou est dépassée : alerte de revue. */
    async expiring() {
      const [all, cfg] = await Promise.all([visibleDocuments(), settings()]);
      const today = ctx.today();
      return all
        .filter(
          (d) =>
            ['validated', 'published'].includes(d.status) &&
            d.expiresAt &&
            (d.expiresAt < today || expiresSoon(d, today, cfg.expiryWarningDays)),
        )
        .sort((x, y) => x.expiresAt.localeCompare(y.expiresAt));
    },
    getSettings: settings,
    async saveSettings(patch) {
      auth.assertCan('settings.global.update');
      const before = await settings();
      const next = { ...before, ...patch, id: DEFAULT_DOCUMENT_SETTINGS.id };
      const errors = validateSettings(next);
      if (Object.keys(errors).length) throw invalid(errors, 'Réglages invalides : ');
      await repo.transact(
        (draft) => {
          draft.documentSettings = [{ ...next }];
        },
        { permission: 'settings.global.update' },
      );
      await ctx.audit.record({
        action: 'document.settings.update',
        actorId: me().id,
        objectType: 'settings',
        objectId: 'documents',
        oldValue: summarise(before),
        newValue: summarise(next),
      });
      return next;
    },
  };

  async function each(ids, task) {
    const done = [];
    const failed = [];
    for (const id of ids) {
      try {
        await task(id);
        done.push(id);
      } catch (error) {
        failed.push({ id, message: error instanceof AppError ? error.userMessage : 'Erreur inattendue.' });
      }
    }
    return { done, failed };
  }
  return service;
}

const pickChanged = (doc, changes) =>
  Object.fromEntries(Object.keys(changes).map((k) => [k, k === 'indexedText' ? `${String(doc[k] ?? '').length} car.` : doc[k]]));
const summarise = (s) => ({
  types: s.types.length,
  categories: s.categories.length,
  allowPublishWithoutValidation: s.allowPublishWithoutValidation,
  lockMinutes: s.lockMinutes,
  consultationLog: s.consultationLog,
  expiryWarningDays: s.expiryWarningDays,
});

export function validateSettings(s) {
  const errors = {};
  const list = (key, label) => {
    const items = s[key];
    if (!Array.isArray(items) || !items.length) errors[key] = `Au moins un élément est nécessaire pour ${label}.`;
    else if (
      items.some((i) => !/^[a-z][a-z0-9_]{1,31}$/.test(i?.code ?? '') || !String(i?.label ?? '').trim() || String(i.label).length > 60)
    )
      errors[key] = `Chaque élément de ${label} : code (a-z, 0-9, _) et libellé (60 caractères max).`;
    else if (new Set(items.map((i) => i.code)).size !== items.length) errors[key] = `Codes en double dans ${label}.`;
  };
  list('types', 'les types');
  list('categories', 'les catégories');
  if (typeof s.allowPublishWithoutValidation !== 'boolean') errors.allowPublishWithoutValidation = 'Valeur oui / non attendue.';
  if (typeof s.consultationLog !== 'boolean') errors.consultationLog = 'Valeur oui / non attendue.';
  if (!Number.isInteger(s.lockMinutes) || s.lockMinutes < 5 || s.lockMinutes > 480)
    errors.lockMinutes = 'La durée du verrou est de 5 à 480 minutes.';
  if (!Number.isInteger(s.expiryWarningDays) || s.expiryWarningDays < 0 || s.expiryWarningDays > 365)
    errors.expiryWarningDays = 'Le délai d’alerte d’expiration est de 0 à 365 jours.';
  return errors;
}
