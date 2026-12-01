/** Revue et validation d'une fiche : relecteurs de la version courante, réponses, décision du validateur, publication par dérogation. */
import { h } from '../../core/dom.js';
import { REVIEW_STATUSES } from '../../modules/methodology/methodology-model.js';
import { badge } from './badge.js';
import { button } from './button.js';
import { governanceForm, selectField, textareaField } from './governance-fields.js';
import { labelIn } from './methodology-ui.js';
import { table } from './table.js';
import { formatDateTime } from '../pages/page-helpers.js';

const TONE = { pending: 'neutral', accepted: 'success', refused: 'danger', needs_changes: 'warning' };

export function methodologyReviewPanel({ card, dir, methods, auth, notify, reload }) {
  const name = (id) => dir.people.find((p) => p.id === id)?.displayName ?? '—';
  const rows = (card.reviews ?? []).filter((r) => r.version === card.version);
  const mine = rows.find((r) => r.reviewerId === dir.me.resourceId && r.status === 'pending');
  const done = (message) => async () => {
    notify('success', message);
    await reload('review');
  };
  const respond = () =>
    governanceForm({
      title: 'Répondre à la revue',
      submitLabel: 'Envoyer la réponse',
      fields: [
        selectField({
          label: 'Réponse',
          name: 'decision',
          required: true,
          options: [
            { value: 'accepted', label: 'Acceptée' },
            { value: 'needs_changes', label: 'À compléter' },
            { value: 'refused', label: 'Refusée' },
          ],
        }),
        textareaField({ label: 'Commentaire (obligatoire sauf acceptation)', name: 'comment' }),
      ],
      onSubmit: async (v) => {
        await methods.reviews.respond(card.id, {
          decision: v.decision,
          comment: v.comment,
          reviewerId: (mine ?? rows.find((r) => r.status === 'pending'))?.reviewerId,
        });
        await done('Réponse enregistrée.')();
      },
    });
  const validate = () =>
    governanceForm({
      title: 'Décision de validation',
      submitLabel: 'Valider la décision',
      fields: [
        selectField({
          label: 'Décision',
          name: 'decision',
          required: true,
          options: [
            { value: 'approved', label: 'Approuvée' },
            { value: 'rejected', label: 'Refusée' },
          ],
        }),
        textareaField({ label: 'Commentaire', name: 'comment' }),
      ],
      onSubmit: async (v) => {
        await methods.reviews.validate(card.id, { decision: v.decision, comment: v.comment });
        await done('Décision enregistrée.')();
      },
    });
  const waiver = () =>
    governanceForm({
      title: 'Publier par dérogation',
      submitLabel: 'Publier',
      intro: 'La fiche n’a pas été validée : la dérogation est journalisée avec son motif.',
      fields: [textareaField({ label: 'Motif de la dérogation', name: 'waiverReason' })],
      onSubmit: async (v) => {
        await methods.reviews.publish(card.id, { waiverReason: v.waiverReason });
        await done('Fiche publiée par dérogation.')();
      },
    });
  const v = card.validation;
  return h(
    'section',
    { class: 'stack', 'aria-label': 'Revue et validation' },
    h(
      'div',
      { class: 'toolbar' },
      mine || (auth.can('methodology.review') && card.status === 'in_review')
        ? button({ label: 'Répondre à la revue', variant: 'primary', onClick: respond, attrs: { 'data-action': 'respond-review' } })
        : null,
      auth.can('methodology.validate') && card.status === 'to_validate'
        ? button({ label: 'Décision de validation', variant: 'primary', onClick: validate, attrs: { 'data-action': 'validate' } })
        : null,
      auth.can('methodology.publish') &&
        dir.settings.allowPublishWithoutValidation &&
        ['draft', 'in_review', 'to_validate'].includes(card.status)
        ? button({ label: 'Publier par dérogation', onClick: waiver, attrs: { 'data-action': 'publish-waiver' } })
        : null,
    ),
    h('p', {}, h('strong', {}, 'Validateur : '), name(card.validatorId)),
    table({
      caption: `Relectures de la version ${card.version}`,
      emptyText: 'Aucune revue demandée pour cette version.',
      columns: [
        { key: 'reviewerId', label: 'Relecteur', render: (r) => name(r.reviewerId) },
        { key: 'status', label: 'Réponse', render: (r) => badge({ label: labelIn(REVIEW_STATUSES, r.status), tone: TONE[r.status] }) },
        { key: 'comment', label: 'Commentaire', render: (r) => r.comment || '—' },
        { key: 'respondedAt', label: 'Date', render: (r) => formatDateTime(r.respondedAt ?? r.requestedAt) },
      ],
      rows,
    }),
    v
      ? h(
          'div',
          { class: 'alert alert--success', role: 'note', 'aria-label': 'Décision de validation' },
          h(
            'p',
            {},
            h('strong', {}, v.decision === 'approved' ? (v.waiver ? 'Dérogation' : 'Validée') : 'Refusée'),
            ` par ${name(v.byId)} le ${formatDateTime(v.at)}.`,
          ),
          v.comment ? h('p', {}, `Commentaire : ${v.comment}`) : null,
        )
      : null,
  );
}
