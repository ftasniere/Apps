/** Revue et validation : demande, réponses des relecteurs, décision du validateur (signature simple), publication. */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { fingerprintOf } from './document-model.js';
import { invalid, rule } from './document-context.js';

const text = (value) => String(value ?? '').trim();

export function createDocumentReviewService(ctx) {
  const { auth, me } = ctx;

  /** Une personne rattachée à un compte ne peut être représentée que par ce compte (ou un Administrateur). */
  async function assertMayAct(resourceId, what) {
    const who = me();
    if (who.role === 'admin' || !resourceId) return;
    const person = (await ctx.resources()).find((r) => r.id === resourceId);
    if (person?.accountLogin && person.accountLogin !== who.login)
      throw new AppError('E_FORBIDDEN', `Seul ${what} désigné (ou un Administrateur) peut effectuer cette action.`);
  }

  return {
    async requestReview(id, { reviewerIds = [], message = '' } = {}) {
      auth.assertCan('documents.review');
      const ids = [...new Set(reviewerIds)];
      if (!ids.length) throw invalid({ reviewers: 'Désignez au moins un relecteur.' }, '');
      const known = new Set((await ctx.resources()).map((r) => r.id));
      if (ids.some((r) => !known.has(r))) throw invalid({ reviewers: 'Un relecteur est introuvable.' }, '');
      await ctx.load(id);
      const who = me();
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp }) => {
          if (doc.status !== 'draft') throw rule('Une revue se demande pour un brouillon.');
          const rows = ids.map((reviewerId) => ({
            id: newId('rvw', { now: ctx.now() }),
            version: doc.version,
            reviewerId,
            requestedAt: stamp,
            requestedById: who.id,
            message: text(message),
            status: 'pending',
          }));
          return { ...doc, status: 'in_review', reviewers: ids, reviews: [...(doc.reviews ?? []), ...rows], lock: null };
        },
        { permission: 'documents.review', action: 'document.review.request' },
      );
      await ctx.log('document.review.request', after, { newValue: { reviewers: ids.length, version: after.version } });
      await ctx.notify('document.review.requested', after, `Revue demandée : « ${after.title} » (${after.version}).`, ids);
      return ctx.display(after);
    },

    /** Réponse d'un relecteur : acceptée, refusée ou à compléter (commentaire obligatoire sauf acceptation). */
    async respond(id, { decision, comment = '', reviewerId = null } = {}) {
      auth.assertCan('documents.review');
      if (!['accepted', 'refused', 'needs_changes'].includes(decision)) throw invalid({ decision: 'Décision de revue inconnue.' }, '');
      const note = text(comment);
      if (decision !== 'accepted' && !note)
        throw invalid({ comment: 'Un commentaire est obligatoire pour refuser ou demander un complément.' }, '');
      await ctx.load(id);
      const who = me();
      const mine = await ctx.myResource();
      const wanted = reviewerId ?? mine?.id ?? null;
      await assertMayAct(wanted, 'le relecteur');
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp }) => {
          if (doc.status !== 'in_review') throw rule('Ce document n’est pas en revue.');
          const pending = doc.reviews.filter((r) => r.version === doc.version && r.status === 'pending');
          const row = pending.find((r) => r.reviewerId === wanted) ?? (!wanted && pending.length === 1 ? pending[0] : null);
          if (!row) throw new AppError('E_FORBIDDEN', 'Aucune revue en attente ne vous est attribuée : indiquez le relecteur concerné.');
          const reviews = doc.reviews.map((r) =>
            r.id === row.id ? { ...r, status: decision, comment: note, respondedAt: stamp, respondedById: who.id } : r,
          );
          const current = reviews.filter((r) => r.version === doc.version);
          const blocked = current.some((r) => ['refused', 'needs_changes'].includes(r.status));
          const complete = current.every((r) => r.status === 'accepted');
          return {
            ...doc,
            reviews,
            ...(blocked ? { status: 'draft', reviewedAt: stamp } : complete ? { status: 'to_validate', reviewedAt: stamp } : {}),
          };
        },
        { permission: 'documents.review', action: 'document.review.respond', reason: note },
      );
      await ctx.log('document.review.respond', after, { reason: note, newValue: { decision, status: after.status } });
      const author = [after.authorId, after.ownerId];
      if (after.status === 'to_validate')
        await ctx.notify('document.validation.requested', after, `Document à valider : « ${after.title} » (${after.version}).`, [
          after.validatorId,
        ]);
      else if (after.status === 'draft')
        await ctx.notify('document.review.completed', after, `Revue terminée avec réserves : « ${after.title} ».`, author);
      return ctx.display(after);
    },

    /** Décision du validateur. Approbation = signature simple : validateur, date, commentaire, version, empreinte. */
    async validate(id, { decision, comment = '' } = {}) {
      auth.assertCan('documents.validate');
      if (!['approved', 'rejected', 'needs_changes'].includes(decision))
        throw invalid({ decision: 'Décision de validation inconnue.' }, '');
      const note = text(comment);
      if (decision !== 'approved' && !note)
        throw invalid({ comment: 'Un commentaire est obligatoire pour refuser ou demander un complément.' }, '');
      const current = await ctx.load(id);
      if (current.status !== 'to_validate')
        throw rule('La validation n’est possible qu’une fois la revue terminée (statut « À valider »).');
      await assertMayAct(current.validatorId, 'le validateur');
      const who = me();
      const fingerprint = await fingerprintOf(current);
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp }) => {
          if (doc.status !== 'to_validate')
            throw rule('La validation n’est possible qu’une fois la revue terminée (statut « À valider »).');
          if (decision !== 'approved') return { ...doc, status: 'draft', validation: null };
          return {
            ...doc,
            status: 'validated',
            validatedAt: stamp,
            validation: {
              validatorId: doc.validatorId ?? null,
              validatedById: who.id,
              at: stamp,
              comment: note,
              version: doc.version,
              fingerprint,
            },
          };
        },
        { permission: 'documents.validate', action: 'document.validate', reason: note },
      );
      await ctx.log('document.validate', after, { reason: note, newValue: { decision, status: after.status, version: after.version } });
      await ctx.notify(
        'document.validated',
        after,
        decision === 'approved' ? `Document validé : « ${after.title} » (${after.version}).` : `Validation refusée : « ${after.title} ».`,
        [after.authorId, after.ownerId],
      );
      return ctx.display(after);
    },

    /** Publication : après validation, ou par dérogation paramétrable avec motif. Notifie la liste de diffusion. */
    async publish(id, { note = '', waiverReason = '' } = {}) {
      auth.assertCan('documents.publish');
      const cfg = await ctx.settings();
      const current = await ctx.load(id);
      const waiver = text(waiverReason);
      const needsWaiver = current.status !== 'validated';
      if (needsWaiver) {
        if (!['draft', 'in_review', 'to_validate'].includes(current.status))
          throw rule('Ce document ne peut pas être publié dans son état actuel.');
        if (!cfg.allowPublishWithoutValidation) throw rule('Un document ne peut être publié qu’après validation.');
        if (!waiver) throw invalid({ waiverReason: 'Un motif de dérogation est obligatoire pour publier sans validation.' }, '');
      }
      const who = me();
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp }) => ({
          ...doc,
          status: 'published',
          publishedAt: stamp,
          lock: null,
          distribution: {
            ...doc.distribution,
            history: [
              ...(doc.distribution?.history ?? []),
              { at: stamp, byId: who.id, recipients: [...(doc.distribution?.listIds ?? [])], note: text(note) || 'Publication' },
            ],
          },
        }),
        { permission: 'documents.publish', action: 'document.publish', reason: waiver || text(note) },
      );
      await ctx.log('document.publish', after, {
        reason: waiver || text(note) || undefined,
        newValue: { version: after.version, waiver: Boolean(waiver) },
      });
      await ctx.notify('document.published', after, `Document publié : « ${after.title} » (${after.version}).`, after.distribution.listIds);
      return ctx.display(after);
    },

    /** Rediffusion d'un document PUBLIÉ à de nouveaux destinataires : liste de diffusion complétée, historique et notification. */
    async distribute(id, { recipientIds = [], note = '' } = {}) {
      auth.assertCan('documents.publish');
      const ids = [...new Set(recipientIds)];
      if (!ids.length) throw invalid({ recipients: 'Désignez au moins un destinataire.' }, '');
      const known = new Set((await ctx.resources()).map((r) => r.id));
      if (ids.some((r) => !known.has(r))) throw invalid({ recipients: 'Un destinataire est introuvable.' }, '');
      const current = await ctx.load(id);
      if (current.status !== 'published') throw rule('Seul un document publié peut être diffusé.');
      const who = me();
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp }) => ({
          ...doc,
          distribution: {
            listIds: [...new Set([...(doc.distribution?.listIds ?? []), ...ids])],
            history: [...(doc.distribution?.history ?? []), { at: stamp, byId: who.id, recipients: ids, note: text(note) || 'Diffusion' }],
          },
        }),
        { permission: 'documents.publish', action: 'document.distribute' },
      );
      await ctx.log('document.distribute', after, { newValue: { recipients: ids.length, version: after.version } });
      await ctx.notify('document.published', after, `Document diffusé : « ${after.title} » (${after.version}).`, ids);
      return ctx.display(after);
    },

    /** Documents qui attendent une action de la personne connectée (revue en attente ou validation). Nécessite un compte associé. */
    async pendingForMe() {
      const mine = await ctx.myResource();
      if (!mine) return [];
      const { documents } = await ctx.repo.snapshot();
      return documents
        .filter(
          (d) =>
            (d.status === 'in_review' &&
              d.reviews.some((r) => r.version === d.version && r.status === 'pending' && r.reviewerId === mine.id)) ||
            (d.status === 'to_validate' && d.validatorId === mine.id),
        )
        .map(ctx.display);
    },
  };
}
