/** Workflow éditorial : demande de revue, réponses des relecteurs, validation, publication (avec dérogation paramétrable), dépublication. */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { LIMITS, VERSIONED_FIELDS, canTransition, nextReviewDate, nextVersion, snapshotOf } from './methodology-model.js';
import { invalid, rule } from './methodology-context.js';

const text = (v) => String(v ?? '').trim();

/** Nouvelle version éditable : l'état courant est conservé en instantané, la fiche redevient un brouillon. */
export function advance(card, { stamp, actor, reason, bump = 'minor', fields = null }) {
  return {
    ...card,
    ...(fields ?? {}),
    version: nextVersion(card.version, bump),
    status: 'draft',
    isLatest: true,
    reviewedAt: null,
    validatedAt: null,
    publishedAt: null,
    validation: null,
    lock: null,
    versions: [...(card.versions ?? []), snapshotOf(card, { at: stamp, byId: actor, reason })].slice(-LIMITS.versions),
  };
}
export const VERSIONED = VERSIONED_FIELDS;

/** @param {object} ctx @param {{ repo: object, service: object }} deps */
export function createMethodologyReviewService(ctx, { repo, service }) {
  const { me } = ctx;

  /** Une personne rattachée à un compte ne peut être représentée que par ce compte (ou un Administrateur). */
  async function assertMayAct(resourceId, what) {
    const who = me();
    if (who.role === 'admin' || !resourceId) return;
    const person = (await ctx.resources()).find((r) => r.id === resourceId);
    if (person?.accountLogin && person.accountLogin !== who.login)
      throw new AppError('E_FORBIDDEN', `Seul ${what} désigné (ou un Administrateur) peut effectuer cette action.`);
  }
  const mutate = (id, change, options) => ctx.mutate(repo, 'cards', id, change, options);
  const involved = (card, extra = []) => [card.authorId, card.reviewerId, card.validatorId, ...(card.contributors ?? []), ...extra];

  return {
    async requestReview(id, { reviewerIds = [], validatorId, message = '' } = {}) {
      await service.allow('review', 'methodology.review');
      const cfg = await service.settings();
      const ids = [...new Set(reviewerIds)];
      if (ids.length < Math.max(1, cfg.minReviewers))
        throw invalid({ reviewers: `Désignez au moins ${Math.max(1, cfg.minReviewers)} relecteur(s).` }, '');
      const known = new Set((await ctx.resources()).map((r) => r.id));
      if (ids.some((r) => !known.has(r)) || (validatorId && !known.has(validatorId)))
        throw invalid({ reviewers: 'Un relecteur ou le validateur est introuvable.' }, '');
      const current = await service.load(id);
      if (!canTransition(current.status, 'in_review')) throw rule('Seul un brouillon peut être soumis à revue.');
      const who = me();
      const { after } = await mutate(
        id,
        (card, { stamp }) => ({
          ...card,
          status: 'in_review',
          validatorId: validatorId ?? card.validatorId,
          reviewerId: ids[0] ?? card.reviewerId,
          reviews: [
            ...(card.reviews ?? []).filter((r) => r.version !== card.version),
            ...ids.map((reviewerId) => ({
              id: newId('rvw', { now: ctx.now() }),
              reviewerId,
              version: card.version,
              status: 'pending',
              comment: '',
              requestedAt: stamp,
              respondedAt: null,
              requestedById: who.id,
            })),
          ],
          lock: null,
        }),
        { permission: 'methodology.review', action: 'methodology.review.request', reason: text(message) || undefined },
      );
      await ctx.log('methodology.review.request', after, {
        objectType: 'methodology',
        reason: text(message) || undefined,
        newValue: { reviewers: ids.length },
      });
      await ctx.notify(
        ids.length ? 'methodology.review.requested' : 'methodology.validation.requested',
        null,
        `Fiche méthode ${ids.length ? 'à relire' : 'à valider'} : « ${after.title} ».`,
        ids.length ? ids : [after.validatorId],
      );
      return service.display(after);
    },

    /** Réponse d'un relecteur : toutes acceptées ⇒ « à valider » ; un refus ou « à compléter » ⇒ retour au brouillon avec commentaire. */
    async respond(id, { decision, comment = '', reviewerId } = {}) {
      await service.allow('review', 'methodology.review');
      if (!['accepted', 'refused', 'needs_changes'].includes(decision))
        throw invalid({ decision: 'Réponse attendue : acceptée, refusée ou à compléter.' }, '');
      if (decision !== 'accepted' && !text(comment))
        throw invalid({ comment: 'Un commentaire est obligatoire sauf pour une acceptation.' }, '');
      const current = await service.load(id);
      if (current.status !== 'in_review') throw rule('Cette fiche n’est pas en revue.');
      const mine = (await ctx.myResource())?.id;
      const target = reviewerId ?? mine;
      const entry = current.reviews.find((r) => r.version === current.version && r.reviewerId === target && r.status === 'pending');
      if (!entry) throw rule('Aucune relecture en attente pour cette personne.');
      await assertMayAct(entry.reviewerId, 'le relecteur');
      const { after } = await mutate(
        id,
        (card, { stamp }) => {
          const reviews = card.reviews.map((r) =>
            r.id === entry.id ? { ...r, status: decision, comment: text(comment), respondedAt: stamp } : r,
          );
          const pending = reviews.filter((r) => r.version === card.version && r.status === 'pending').length;
          const status = decision !== 'accepted' ? 'draft' : pending === 0 ? 'to_validate' : 'in_review';
          return { ...card, reviews, status, reviewedAt: status === 'to_validate' ? stamp : card.reviewedAt };
        },
        { permission: 'methodology.review', action: 'methodology.review.respond', reason: text(comment) || undefined },
      );
      await ctx.log('methodology.review.respond', after, {
        objectType: 'methodology',
        reason: text(comment) || undefined,
        newValue: { decision },
      });
      await ctx.notify(
        after.status === 'to_validate' ? 'methodology.validation.requested' : 'methodology.review.completed',
        null,
        `Revue de « ${after.title} » : ${decision === 'accepted' ? 'acceptée' : 'à reprendre'}.`,
        after.status === 'to_validate' ? [after.validatorId] : involved(after),
      );
      return service.display(after);
    },

    async validate(id, { decision, comment = '' } = {}) {
      await service.allow('validate', 'methodology.validate');
      if (!['approved', 'rejected'].includes(decision)) throw invalid({ decision: 'Décision attendue : approuvée ou refusée.' }, '');
      if (decision === 'rejected' && !text(comment)) throw invalid({ comment: 'Un commentaire est obligatoire pour refuser.' }, '');
      const current = await service.load(id);
      if (current.status !== 'to_validate') throw rule('Seule une fiche à valider peut faire l’objet d’une décision.');
      await assertMayAct(current.validatorId, 'le validateur');
      const who = me();
      const { after } = await mutate(
        id,
        (card, { stamp }) => ({
          ...card,
          status: decision === 'approved' ? 'validated' : 'draft',
          validatedAt: decision === 'approved' ? stamp : null,
          validation: { decision, byId: who.id, at: stamp, comment: text(comment), waiver: false },
        }),
        { permission: 'methodology.validate', action: 'methodology.validate', reason: text(comment) || undefined },
      );
      await ctx.log('methodology.validate', after, {
        objectType: 'methodology',
        reason: text(comment) || undefined,
        newValue: { decision },
      });
      await ctx.notify(
        'methodology.validated',
        null,
        `Fiche « ${after.title} » ${decision === 'approved' ? 'validée' : 'refusée'}.`,
        involved(after),
      );
      return service.display(after);
    },

    /** Publication : seulement après validation, sauf dérogation paramétrable (motif obligatoire). */
    async publish(id, { note = '', waiverReason = '' } = {}) {
      await service.allow('publish', 'methodology.publish');
      const cfg = await service.settings();
      const current = await service.load(id);
      const waiver = text(waiverReason);
      const needsWaiver = current.status !== 'validated';
      if (needsWaiver) {
        if (!['draft', 'in_review', 'to_validate'].includes(current.status))
          throw rule('Cette fiche ne peut pas être publiée dans son état actuel.');
        if (!cfg.allowPublishWithoutValidation) throw rule('Une fiche ne peut être publiée qu’après validation.');
        if (!waiver) throw invalid({ waiverReason: 'Un motif de dérogation est obligatoire pour publier sans validation.' }, '');
      }
      const { after } = await mutate(
        id,
        (card, { stamp }) => ({
          ...card,
          status: 'published',
          publishedAt: stamp,
          lock: null,
          reviewDueAt: nextReviewDate(stamp, cfg.reviewIntervalMonths),
          validation: needsWaiver ? { decision: 'approved', byId: me().id, at: stamp, comment: waiver, waiver: true } : card.validation,
          validatedAt: card.validatedAt ?? (needsWaiver ? stamp : null),
        }),
        { permission: 'methodology.publish', action: 'methodology.publish', reason: waiver || text(note) || undefined },
      );
      await ctx.log('methodology.publish', after, {
        objectType: 'methodology',
        reason: waiver || text(note) || undefined,
        newValue: { version: after.version, waiver: needsWaiver },
      });
      await ctx.notify('methodology.published', null, `Fiche publiée : « ${after.title} » (${after.version}).`, involved(after));
      return service.display(after);
    },

    /** Dépublication : la fiche repasse en brouillon dans une NOUVELLE version (motif obligatoire) ; l'ancienne reste dans l'historique. */
    async unpublish(id, { reason } = {}) {
      await service.allow('publish', 'methodology.publish');
      if (!text(reason)) throw invalid({ reason: 'Un motif est obligatoire pour dépublier une fiche.' }, '');
      const current = await service.load(id);
      if (current.status !== 'published') throw rule('Seule une fiche publiée peut être dépubliée.');
      const { after } = await mutate(id, (card, { stamp, actor }) => advance(card, { stamp, actor, reason: text(reason) }), {
        permission: 'methodology.publish',
        action: 'methodology.unpublish',
        reason: text(reason),
      });
      await ctx.log('methodology.unpublish', after, {
        objectType: 'methodology',
        reason: text(reason),
        newValue: { version: after.version },
      });
      return service.display(after);
    },
  };
}
