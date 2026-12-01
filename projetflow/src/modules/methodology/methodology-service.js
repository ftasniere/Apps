/**
 * Service « fiches méthode » : création, modification d'un BROUILLON, duplication, verrou, archivage, suppression logique,
 * commentaires, actions groupées, export et import de la bibliothèque, réglages. Chaque action : droit (matrice figée, éventuellement
 * RESTREINTE par l'Administrateur, jamais élargie) → validation → écriture → journal.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { parseJson } from '../../core/safe-json.js';
import { searchCards, paginate, suggest } from './methodology-search.js';
import {
  DEFAULT_SETTINGS,
  LIMITS,
  RESTRICTABLE_ACTIONS,
  VERSIONED_FIELDS,
  canSeeCard,
  canTransition,
  reviewDue,
} from './methodology-model.js';
import { validateCard } from './methodology-validator.js';
import { invalid, notFound, rule } from './methodology-context.js';

export const EDITABLE_FIELDS = Object.freeze([...VERSIONED_FIELDS, 'code', 'authorId', 'contributors', 'reviewerId', 'validatorId']);
const pick = (input = {}) => Object.fromEntries(EDITABLE_FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
const text = (v) => String(v ?? '').trim();
const LIST_STATUSES = ['draft', 'in_review', 'to_validate', 'validated', 'published', 'obsolete'];
const MAX_IMPORT = 5 * 1024 * 1024;
const FORMAT = 'projetflow-methodology';

/** Fiche neuve : valeurs par défaut de tous les champs. */
export function newCardRecord(input, { id, now, actorId, code }) {
  return {
    id,
    code,
    title: input.title,
    shortDescription: input.shortDescription ?? '',
    longDescription: input.longDescription ?? [],
    version: '1.0',
    isLatest: true,
    status: 'draft',
    language: input.language ?? 'fr',
    phase: input.phase,
    relatedPhases: input.relatedPhases ?? [],
    category: input.category,
    type: input.type,
    maturityLevel: input.maturityLevel ?? null,
    targetRoles: input.targetRoles ?? [],
    objectives: input.objectives ?? [],
    whenToUse: input.whenToUse ?? [],
    inputs: input.inputs ?? [],
    outputs: input.outputs ?? [],
    steps: input.steps ?? [],
    roles: input.roles ?? [],
    rules: input.rules ?? [],
    pitfalls: input.pitfalls ?? [],
    successCriteria: input.successCriteria ?? [],
    keywords: input.keywords ?? [],
    tags: input.tags ?? [],
    deliverables: input.deliverables ?? [],
    tools: input.tools ?? [],
    standards: input.standards ?? [],
    references: input.references ?? [],
    linkedTemplates: input.linkedTemplates ?? [],
    linkedDocuments: input.linkedDocuments ?? [],
    relatedMethodCards: input.relatedMethodCards ?? [],
    linkedObjects: [],
    authorId: input.authorId ?? null,
    contributors: input.contributors ?? [],
    reviewerId: input.reviewerId ?? null,
    validatorId: input.validatorId ?? null,
    reviews: [],
    validation: null,
    comments: [],
    lock: null,
    versions: [],
    createdAt: now,
    createdBy: actorId,
    updatedAt: now,
    updatedBy: actorId,
    reviewedAt: null,
    validatedAt: null,
    publishedAt: null,
    reviewDueAt: null,
    deletedAt: null,
    usageStats: { duplications: 0, tasks: 0, risks: 0, decisions: 0, documents: 0, links: 0 },
    customFields: input.customFields ?? {},
    audit: [],
  };
}

/** @param {object} ctx @param {{ repo: object, taxonomy: object, templatesRepo: object, customFields?: object }} deps */
export function createMethodologyService(ctx, { repo, taxonomy, templatesRepo, customFields }) {
  const { auth, me } = ctx;
  let reviewsRef = null;

  async function settings() {
    const { settings: stored } = await repo.snapshot();
    const found = stored.find((s) => s.id === DEFAULT_SETTINGS.id) ?? {};
    return { ...DEFAULT_SETTINGS, ...found, allowedRoles: { ...DEFAULT_SETTINGS.allowedRoles, ...(found.allowedRoles ?? {}) } };
  }
  /** Droit de la matrice figée ET restriction éventuelle : un fichier modifié à la main ne peut jamais élargir un droit. */
  async function allow(action, permission) {
    auth.assertCan(permission);
    if (!RESTRICTABLE_ACTIONS.includes(action)) return;
    const cfg = await settings();
    if (!cfg.allowedRoles[action]?.includes(me().role))
      throw new AppError('E_FORBIDDEN', 'Cette action a été restreinte par un Administrateur.');
  }
  async function refs() {
    const [codes, people, { cards }, { templates }] = await Promise.all([
      taxonomy.codes(),
      ctx.resources(),
      repo.snapshot(),
      templatesRepo.snapshot(),
    ]);
    return {
      taxonomy: codes,
      resourceIds: new Set(people.map((r) => r.id)),
      cardIds: new Set(cards.filter((c) => !c.deletedAt).map((c) => c.id)),
      templateIds: new Set(templates.filter((t) => !t.deletedAt).map((t) => t.id)),
    };
  }
  const display = (card) => ({ ...card, reviewDue: reviewDue(card, ctx.today()) });
  async function load(id) {
    const { cards } = await repo.snapshot();
    const found = cards.find((c) => c.id === id);
    if (!found || !canSeeCard(found, me().role)) throw notFound('Fiche méthode');
    return ctx.clone(found);
  }
  const nextCode = (cards) => {
    const max = cards.reduce((m, c) => Math.max(m, Number(/^FM-(\d+)$/.exec(c.code ?? '')?.[1] ?? 0)), 0);
    return `FM-${String(max + 1).padStart(3, '0')}`;
  };
  const assertEditable = (card, who, at) => {
    if (card.status !== 'draft') throw rule('Seul un brouillon peut être modifié : créez une nouvelle version d’une fiche publiée.');
    if (card.lock && card.lock.expiresAt > at && card.lock.byId !== who.id)
      throw new AppError('E_LOCKED', `Cette fiche est en cours d’édition par ${card.lock.byLabel}.`);
  };
  const clean = (input) => {
    const out = pick(input);
    for (const k of ['title', 'shortDescription', 'code']) if (typeof out[k] === 'string') out[k] = out[k].trim();
    for (const k of ['keywords', 'tags']) if (out[k]) out[k] = [...new Set(out[k].map((t) => String(t).trim()).filter(Boolean))];
    return out;
  };

  const service = {
    settings,
    allow,
    load,
    display,
    /** Les actions groupées de publication passent par le service de revue (branché à la composition). */
    attachReviews(reviews) {
      reviewsRef = reviews;
    },

    /** Liste filtrée, triée, paginée ; facettes calculées sur l'ensemble des résultats (avant pagination). */
    async list(criteria = {}, { page = 1, size = 20 } = {}) {
      auth.assertCan('methodology.read');
      const { cards } = await repo.snapshot();
      const role = me().role;
      const today = ctx.today();
      const visible = cards
        .filter((c) => canSeeCard(c, role) && (role === 'admin' || !c.deletedAt))
        .map((c) => ({ ...c, reviewDue: reviewDue(c, today) }));
      const filters = { ...criteria.filters };
      if (!filters.statuses?.length)
        filters.statuses = [
          ...LIST_STATUSES,
          ...(filters.includeArchived ? ['archived'] : []),
          ...(filters.includeDeleted && role === 'admin' ? ['deleted'] : []),
        ];
      const { items, total, query } = searchCards(visible, { ...criteria, filters });
      const facet = (key) => {
        const counts = {};
        for (const { card } of items)
          for (const v of Array.isArray(card[key]) ? card[key] : [card[key]]) if (v) counts[v] = (counts[v] ?? 0) + 1;
        return counts;
      };
      return {
        ...paginate(
          items.map((i) => ({ ...i.card, score: i.score, popularity: i.popularity })),
          { page, size },
        ),
        total,
        query,
        facets: { phase: facet('phase'), category: facet('category'), type: facet('type'), status: facet('status') },
      };
    },
    get: (id) => load(id).then(display),

    /** Suggestions de recherche (titres, mots-clés, étiquettes, catégories) parmi les fiches visibles. */
    async suggestions(prefix) {
      auth.assertCan('methodology.read');
      const [{ cards }, tax] = await Promise.all([repo.snapshot(), taxonomy.get()]);
      const role = me().role;
      const labels = Object.fromEntries(tax.lists.categories.map((c) => [c.code, c.label]));
      return suggest(
        cards.filter((c) => canSeeCard(c, role) && !c.deletedAt),
        prefix,
        { labels },
      );
    },

    async create(input) {
      await allow('create', 'methodology.create');
      const [r, mine] = await Promise.all([refs(), ctx.myResource()]);
      const base = clean(input);
      if (!base.authorId && mine) base.authorId = mine.id;
      if (customFields) base.customFields = await customFields.prepare('methodology', base.customFields, { entityValues: base });
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          const code = base.code || nextCode(draft.cards);
          if (draft.cards.some((c) => !c.deletedAt && c.code === code))
            throw invalid({ code: 'Ce code est déjà utilisé par une autre fiche.' });
          const record = newCardRecord(base, { id: newId('mth', { now: ctx.now() }), now: stamp, actorId: actor, code });
          const { valid, errors } = validateCard(record, r);
          if (!valid) throw invalid(errors, 'La fiche contient des erreurs : ');
          record.audit = [{ at: stamp, actorId: actor, action: 'methodology.create' }];
          draft.cards.push(record);
          created = record;
        },
        { permission: 'methodology.create' },
      );
      await ctx.log('methodology.create', created, {
        objectType: 'methodology',
        newValue: { code: created.code, title: created.title, phase: created.phase, category: created.category, type: created.type },
      });
      return display(created);
    },

    /** Modification d'un BROUILLON (verrou d'un autre éditeur respecté) ; l'enregistrement lève le verrou de son détenteur. */
    async update(id, patch) {
      await allow('update', 'methodology.update');
      const current = await load(id);
      const changes = clean(patch);
      if (customFields && changes.customFields !== undefined)
        changes.customFields = await customFields.prepare('methodology', changes.customFields, {
          entityValues: { ...current, ...changes },
          previous: current.customFields,
        });
      const r = await refs();
      const who = me();
      const { before, after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (card, { stamp, all }) => {
          assertEditable(card, who, stamp);
          if (changes.code && all.some((c) => c.id !== id && !c.deletedAt && c.code === changes.code))
            throw invalid({ code: 'Ce code est déjà utilisé par une autre fiche.' });
          const next = { ...card, ...changes, lock: card.lock?.byId === who.id ? null : card.lock };
          const { valid, errors } = validateCard(next, r);
          if (!valid) throw invalid(errors, 'La fiche contient des erreurs : ');
          return next;
        },
        { permission: 'methodology.update', action: 'methodology.update' },
      );
      await ctx.log('methodology.update', after, {
        objectType: 'methodology',
        oldValue: { title: before.title },
        newValue: { fields: Object.keys(changes) },
      });
      return display(after);
    },

    /** Copie en brouillon (version 1.0, sans revues, liens ni statistiques) ; le compteur de duplications de l'original augmente. */
    async duplicate(id) {
      await allow('create', 'methodology.create');
      const source = await load(id);
      const mine = await ctx.myResource();
      let copy;
      await repo.transact(
        (draft, { stamp, actor }) => {
          const input = Object.fromEntries(
            VERSIONED_FIELDS.filter((k) => source[k] !== undefined).map((k) => [k, structuredClone(source[k])]),
          );
          copy = newCardRecord(
            { ...input, title: `${source.title} (copie)`.slice(0, LIMITS.title), authorId: mine?.id ?? source.authorId },
            { id: newId('mth', { now: ctx.now() }), now: stamp, actorId: actor, code: nextCode(draft.cards) },
          );
          copy.audit = [{ at: stamp, actorId: actor, action: 'methodology.duplicate', reason: `Copie de ${source.code}` }];
          draft.cards.push(copy);
          const original = draft.cards.find((c) => c.id === id);
          if (original) original.usageStats = { ...original.usageStats, duplications: (original.usageStats?.duplications ?? 0) + 1 };
        },
        { permission: 'methodology.create' },
      );
      await ctx.log('methodology.duplicate', copy, { objectType: 'methodology', newValue: { from: source.code, code: copy.code } });
      return display(copy);
    },

    async lock(id) {
      await allow('update', 'methodology.update');
      await load(id);
      const cfg = await settings();
      const who = me();
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (card, { stamp }) => {
          if (card.status !== 'draft') throw rule('Seul un brouillon peut être verrouillé pour édition.');
          if (card.lock && card.lock.expiresAt > stamp && card.lock.byId !== who.id)
            throw new AppError('E_LOCKED', `Cette fiche est en cours d’édition par ${card.lock.byLabel}.`);
          return {
            ...card,
            lock: {
              byId: who.id,
              byLabel: who.login ?? who.id,
              at: stamp,
              expiresAt: new Date(new Date(stamp).getTime() + cfg.lockMinutes * 60_000).toISOString(),
            },
          };
        },
        { permission: 'methodology.update', action: 'methodology.lock' },
      );
      await ctx.log('methodology.lock', after, { objectType: 'methodology' });
      return display(after);
    },
    async unlock(id, { force = false } = {}) {
      await allow('update', 'methodology.update');
      await load(id);
      const who = me();
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (card) => {
          if (!card.lock) return card;
          if (card.lock.byId !== who.id && !(force && who.role === 'admin'))
            throw new AppError('E_FORBIDDEN', 'Seul le détenteur du verrou ou un Administrateur peut le lever.');
          return { ...card, lock: null };
        },
        { permission: 'methodology.update', action: 'methodology.unlock' },
      );
      await ctx.log('methodology.unlock', after, { objectType: 'methodology', reason: force ? 'forcé' : undefined });
      return display(after);
    },

    async markObsolete(id, { reason } = {}) {
      await allow('publish', 'methodology.publish');
      if (!text(reason)) throw invalid({ reason: 'Un motif est obligatoire pour rendre une fiche obsolète.' }, '');
      const current = await load(id);
      if (!canTransition(current.status, 'obsolete')) throw rule('Seule une fiche publiée peut être rendue obsolète.');
      const { after } = await ctx.mutate(repo, 'cards', id, (c) => ({ ...c, status: 'obsolete' }), {
        permission: 'methodology.publish',
        action: 'methodology.obsolete',
        reason: text(reason),
      });
      await ctx.log('methodology.obsolete', after, { objectType: 'methodology', reason: text(reason) });
      return display(after);
    },
    async archive(id, reason = '') {
      await allow('publish', 'methodology.publish');
      const current = await load(id);
      if (['archived', 'deleted', 'in_review', 'to_validate'].includes(current.status))
        throw rule('Cette fiche ne peut pas être archivée dans son état actuel.');
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (c) => ({ ...c, status: 'archived', statusBeforeArchive: c.status, lock: null }),
        { permission: 'methodology.publish', action: 'methodology.archive', reason: text(reason) || undefined },
      );
      await ctx.log('methodology.archive', after, { objectType: 'methodology', reason: text(reason) || undefined });
      return display(after);
    },
    async unarchive(id) {
      await allow('publish', 'methodology.publish');
      const current = await load(id);
      if (current.status !== 'archived') throw rule('Cette fiche n’est pas archivée.');
      const { after } = await ctx.mutate(repo, 'cards', id, (c) => ({ ...c, status: 'draft', statusBeforeArchive: null }), {
        permission: 'methodology.publish',
        action: 'methodology.unarchive',
      });
      await ctx.log('methodology.unarchive', after, { objectType: 'methodology' });
      return display(after);
    },

    /** Suppression LOGIQUE (Administrateur, motif obligatoire) : la fiche et son historique restent dans le fichier. */
    async remove(id, reason) {
      await allow('delete', 'methodology.delete');
      if (!text(reason)) throw invalid({ reason: 'Un motif est obligatoire pour supprimer une fiche.' }, '');
      const current = await load(id);
      if (current.status === 'deleted') throw rule('Cette fiche est déjà supprimée.');
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (c, { stamp }) => ({
          ...c,
          status: 'deleted',
          statusBeforeDelete: c.status,
          deletedAt: stamp,
          deletedReason: text(reason),
          lock: null,
        }),
        { permission: 'methodology.delete', action: 'methodology.delete', reason: text(reason) },
      );
      await ctx.log('methodology.delete', after, { objectType: 'methodology', reason: text(reason) });
      return display(after);
    },
    async restoreDeleted(id) {
      await allow('delete', 'methodology.delete');
      const current = await load(id);
      if (current.status !== 'deleted') throw rule('Cette fiche n’est pas supprimée.');
      const { after } = await ctx.mutate(repo, 'cards', id, (c) => ({ ...c, status: 'draft', deletedAt: null, deletedReason: '' }), {
        permission: 'methodology.delete',
        action: 'methodology.undelete',
      });
      await ctx.log('methodology.undelete', after, { objectType: 'methodology' });
      return display(after);
    },

    async addComment(id, { text: body, parentId = null } = {}) {
      auth.assertCan('methodology.update');
      const content = text(body);
      if (!content) throw invalid({ text: 'Le commentaire ne peut pas être vide.' }, '');
      if (content.length > 4000) throw invalid({ text: 'Le commentaire ne doit pas dépasser 4 000 caractères.' }, '');
      await load(id);
      const mine = await ctx.myResource();
      const who = me();
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (card, { stamp }) => {
          if ((card.comments ?? []).length >= LIMITS.comments) throw rule(`Limite de ${LIMITS.comments} commentaires atteinte.`);
          if (parentId && !card.comments.some((c) => c.id === parentId)) throw notFound('Commentaire');
          return {
            ...card,
            comments: [
              ...(card.comments ?? []),
              {
                id: newId('cmt', { now: ctx.now() }),
                authorId: who.id,
                authorLabel: mine?.displayName ?? who.login ?? 'Anonyme',
                text: content,
                at: stamp,
                parentId,
              },
            ],
          };
        },
        { permission: 'methodology.update', action: 'methodology.comment' },
      );
      await ctx.log('methodology.comment', after, { objectType: 'methodology' });
      return display(after);
    },

    /** Actions groupées : chaque fiche est traitée seule ; les refus sont rapportés sans interrompre les autres. */
    async bulk(ids, action, options = {}) {
      auth.assertCan('methodology.read');
      const done = [];
      const failed = [];
      for (const id of [...new Set(ids)]) {
        try {
          if (action === 'archive') await this.archive(id, options.reason);
          else if (action === 'category') await this.setCategory(id, options.category);
          else if (action === 'publish') await reviewsRef.publish(id, options);
          else throw invalid({ action: 'Action groupée inconnue.' }, '');
          done.push(id);
        } catch (error) {
          failed.push({ id, message: error.message });
        }
      }
      await ctx.audit.record({
        action: 'methodology.bulk',
        actorId: me().id,
        objectType: 'methodology',
        objectId: 'bulk',
        newValue: { action, done: done.length, failed: failed.length },
      });
      return { done, failed };
    },
    async setCategory(id, category) {
      await allow('update', 'methodology.update');
      const current = await load(id);
      const r = await refs();
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (card) => {
          if (card.status !== 'draft') throw rule('Seul un brouillon peut être modifié : créez une nouvelle version d’une fiche publiée.');
          const next = { ...card, category };
          const { valid, errors } = validateCard(next, r);
          if (!valid) throw invalid(errors);
          return next;
        },
        { permission: 'methodology.update', action: 'methodology.update' },
      );
      await ctx.log('methodology.update', after, {
        objectType: 'methodology',
        oldValue: { category: current.category },
        newValue: { category },
      });
      return display(after);
    },

    // --- Export et import de la bibliothèque ---------------------------------------------------------------------------------------------
    /** Export JSON (contenu seulement : ni revues, commentaires, verrous, statistiques ni journal). Rien n'est écrit sur OneDrive. */
    async exportLibrary({ ids = null } = {}) {
      await allow(null, 'methodology.export');
      const { cards } = await repo.snapshot();
      const role = me().role;
      const picked = cards.filter((c) => canSeeCard(c, role) && c.status !== 'deleted' && (!ids || ids.includes(c.id)));
      const [tax, { templates }] = await Promise.all([taxonomy.get(), templatesRepo.snapshot()]);
      const payload = {
        format: FORMAT,
        version: 1,
        exportedAt: ctx.stamp(),
        taxonomy: tax.lists,
        templates: templates
          .filter((t) => !t.deletedAt)
          .map((t) => Object.fromEntries(Object.entries(t).filter(([k]) => !['audit', 'deletedAt'].includes(k)))),
        cards: picked.map((c) => ({
          code: c.code,
          version: c.version,
          status: c.status,
          ...Object.fromEntries(VERSIONED_FIELDS.filter((k) => c[k] !== undefined && k !== 'customFields').map((k) => [k, c[k]])),
        })),
      };
      await ctx.audit.record({
        action: 'methodology.export',
        actorId: me().id,
        objectType: 'methodology',
        objectId: 'library',
        newValue: { cards: picked.length },
      });
      return {
        filename: `fiches-methode-${ctx.today()}.json`,
        mime: 'application/json',
        text: JSON.stringify(payload, null, 2),
        count: picked.length,
      };
    },
    /**
     * Import (Administrateur) : toutes les fiches importées arrivent en BROUILLON, avec de nouveaux identifiants ; un code déjà pris
     * est renuméroté. `dryRun` : rapport sans écriture. La taxonomie du fichier n'est jamais fusionnée : une valeur inconnue est une erreur.
     */
    async importLibrary(raw, { dryRun = true } = {}) {
      await allow(null, 'methodology.import');
      if (typeof raw !== 'string' || raw.length > MAX_IMPORT) throw invalid({ file: 'Fichier absent ou supérieur à 5 Mo.' }, '');
      let data;
      try {
        data = parseJson(raw);
      } catch {
        throw invalid({ file: 'Fichier JSON illisible.' }, '');
      }
      if (data?.format !== FORMAT || data.version !== 1 || !Array.isArray(data.cards))
        throw invalid({ file: 'Ce fichier n’est pas une bibliothèque de fiches méthode ProjetFlow.' }, '');
      if (data.cards.length > 2000) throw invalid({ file: 'Au plus 2 000 fiches par import.' }, '');
      const r = await refs();
      const report = { total: data.cards.length, valid: [], invalid: [] };
      const prepared = [];
      data.cards.forEach((entry, index) => {
        const input = pick(entry);
        const candidate = newCardRecord(input, { id: `mth_import_${index}`, now: ctx.stamp(), actorId: me().id, code: entry.code ?? '' });
        const { valid, errors } = validateCard(candidate, { ...r, cardIds: undefined, templateIds: undefined, resourceIds: undefined });
        if (valid) {
          prepared.push({ input, code: entry.code });
          report.valid.push({ index, title: input.title });
        } else report.invalid.push({ index, title: input.title ?? `Fiche ${index + 1}`, errors });
      });
      if (dryRun || !prepared.length) return { ...report, imported: 0, dryRun: true };
      let imported = 0;
      await repo.transact(
        (draft, { stamp, actor }) => {
          for (const { input, code } of prepared) {
            const taken = (c) => draft.cards.some((x) => !x.deletedAt && x.code === c);
            const record = newCardRecord(
              { ...input, relatedMethodCards: [], linkedTemplates: [] },
              {
                id: newId('mth', { now: ctx.now() }),
                now: stamp,
                actorId: actor,
                code: code && !taken(code) ? code : nextCode(draft.cards),
              },
            );
            record.audit = [{ at: stamp, actorId: actor, action: 'methodology.import' }];
            draft.cards.push(record);
            imported += 1;
          }
        },
        { permission: 'methodology.import' },
      );
      await ctx.audit.record({
        action: 'methodology.import',
        actorId: me().id,
        objectType: 'methodology',
        objectId: 'library',
        newValue: { imported, rejected: report.invalid.length },
      });
      return { ...report, imported, dryRun: false };
    },

    async saveSettings(patch) {
      auth.assertCan('methodology.settings');
      const before = await settings();
      const next = {
        ...before,
        ...patch,
        id: DEFAULT_SETTINGS.id,
        allowedRoles: { ...before.allowedRoles, ...(patch.allowedRoles ?? {}) },
      };
      const errors = {};
      if (typeof next.allowPublishWithoutValidation !== 'boolean') errors.allowPublishWithoutValidation = 'Valeur oui / non attendue.';
      for (const [key, min, max] of [
        ['minReviewers', 1, 10],
        ['lockMinutes', 5, 480],
        ['reviewIntervalMonths', 1, 60],
      ])
        if (!Number.isInteger(next[key]) || next[key] < min || next[key] > max) errors[key] = `Valeur entière de ${min} à ${max} attendue.`;
      for (const action of RESTRICTABLE_ACTIONS) {
        const roles = next.allowedRoles[action];
        const widest = DEFAULT_SETTINGS.allowedRoles[action];
        if (!Array.isArray(roles) || roles.some((x) => !widest.includes(x)))
          errors[`allowedRoles.${action}`] =
            'Les droits ne peuvent être que restreints : un rôle absent de la matrice ne peut pas être ajouté.';
        else if (!roles.includes('admin')) errors[`allowedRoles.${action}`] = 'L’Administrateur doit conserver ce droit.';
      }
      if (Object.keys(errors).length) throw invalid(errors, 'Réglages invalides : ');
      await repo.transact(
        (draft) => {
          draft.settings = [{ ...next }];
        },
        { permission: 'methodology.settings' },
      );
      await ctx.audit.record({
        action: 'methodology.settings.update',
        actorId: me().id,
        objectType: 'settings',
        objectId: 'methodology',
        oldValue: before,
        newValue: next,
      });
      return next;
    },

    /** Données de référence pour les formulaires et filtres : taxonomie, personnes, réglages. */
    async directory() {
      const [tax, people, cfg, mine, projects] = await Promise.all([
        taxonomy.get(),
        ctx.resources(),
        settings(),
        ctx.myResource(),
        ctx.visibleProjects().catch(() => new Map()),
      ]);
      return {
        taxonomy: tax,
        projects: [...projects.values()].map((p) => ({ id: p.id, name: p.name, code: p.code })),
        people: people.map((p) => ({ id: p.id, displayName: p.displayName, accountLogin: p.accountLogin ?? null })),
        settings: cfg,
        me: { ...me(), resourceId: mine?.id ?? null },
      };
    },
  };
  return service;
}
