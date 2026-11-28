import { h } from '../../core/dom.js';
import { REVIEW_STATUSES, labelOf } from '../../modules/documents/document-model.js';
import { badge } from './badge.js';
import { button } from './button.js';
import { table } from './table.js';
import { formatDateTime } from '../pages/page-helpers.js';

const TONE = { pending: 'neutral', accepted: 'success', refused: 'danger', needs_changes: 'warning' };

/**
 * Panneau de revue et de validation : relecteurs et réponses de la version courante, signature, actions selon l'état.
 * @param {{ doc: object, people: Record<string,string>, can: Record<string, boolean>, actions: Record<string, () => void> }} options
 */
export function documentReviewPanel({ doc, people, can, actions }) {
  const rows = (doc.reviews ?? []).filter((r) => r.version === doc.version);
  const name = (id) => people[id] ?? '—';
  const sig = doc.validation;
  return h(
    'section',
    { class: 'stack', 'aria-label': 'Revue et validation' },
    h(
      'div',
      { class: 'toolbar' },
      can.requestReview && doc.status === 'draft'
        ? button({
            label: 'Demander une revue',
            variant: 'primary',
            onClick: actions.requestReview,
            attrs: { 'data-action': 'request-review' },
          })
        : null,
      can.respond && doc.status === 'in_review'
        ? button({ label: 'Répondre à la revue', variant: 'primary', onClick: actions.respond, attrs: { 'data-action': 'respond-review' } })
        : null,
      can.validate && doc.status === 'to_validate'
        ? button({ label: 'Décision de validation', variant: 'primary', onClick: actions.validate, attrs: { 'data-action': 'validate' } })
        : null,
      can.publish && (doc.status === 'validated' || (can.waiver && ['draft', 'in_review', 'to_validate'].includes(doc.status)))
        ? button({
            label: doc.status === 'validated' ? 'Publier' : 'Publier par dérogation',
            variant: doc.status === 'validated' ? 'primary' : 'secondary',
            onClick: actions.publish,
            attrs: { 'data-action': 'publish' },
          })
        : null,
    ),
    h('p', {}, h('strong', {}, 'Validateur : '), name(doc.validatorId)),
    table({
      caption: `Relectures de la version ${doc.version}`,
      emptyText: 'Aucune revue demandée pour cette version.',
      columns: [
        { key: 'reviewerId', label: 'Relecteur', render: (r) => name(r.reviewerId) },
        { key: 'status', label: 'Réponse', render: (r) => badge({ label: labelOf(REVIEW_STATUSES, r.status), tone: TONE[r.status] }) },
        { key: 'comment', label: 'Commentaire', render: (r) => r.comment || '—' },
        { key: 'respondedAt', label: 'Date', render: (r) => formatDateTime(r.respondedAt ?? r.requestedAt) },
      ],
      rows,
    }),
    sig
      ? h(
          'div',
          { class: 'alert alert--success', role: 'note', 'aria-label': 'Signature de validation' },
          h(
            'p',
            {},
            h('strong', {}, 'Validé'),
            ` par ${name(sig.validatorId) === '—' ? 'le validateur' : name(sig.validatorId)} le ${formatDateTime(sig.at)} (version ${sig.version}).`,
          ),
          sig.comment ? h('p', {}, `Commentaire : ${sig.comment}`) : null,
          h('p', { class: 'field__hint' }, 'Empreinte de signature : ', h('code', {}, sig.fingerprint)),
        )
      : null,
  );
}
