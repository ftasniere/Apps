import { h } from '../../core/dom.js';
import { badge } from './badge.js';
import { button } from './button.js';
import { DECISION_STATUSES, isLocked } from '../../modules/governance/decision-service.js';
import { formatDate } from '../pages/page-helpers.js';

const TONE = { pending: 'warning', approved: 'success', rejected: 'danger', deferred: 'info' };

export function decisionCard({ decision, resourceName, can, on, docsHref = null, contextual = null }) {
  const locked = isLocked(decision);
  const status = DECISION_STATUSES.find((s) => s.code === decision.status);
  return h(
    'article',
    { class: 'card decision-card', 'data-decision': decision.id, 'data-entity': `decision:${decision.id}`, 'aria-label': decision.subject },
    h(
      'div',
      { class: 'card__body stack' },
      h('h3', { class: 'card__title' }, decision.subject),
      h(
        'p',
        { class: 'toolbar' },
        badge({ label: status?.label ?? decision.status, tone: TONE[decision.status] ?? 'neutral' }),
        badge({ label: `Version ${decision.version ?? 1}` }),
        locked ? badge({ label: 'Figée', tone: 'neutral' }) : null,
        decision.supersededById ? badge({ label: 'Remplacée', tone: 'warning' }) : null,
      ),
      decision.context ? h('p', {}, decision.context) : null,
      decision.options?.length
        ? h(
            'ul',
            { 'aria-label': 'Options' },
            ...decision.options.map((o) => h('li', {}, o.id === decision.chosenOptionId ? `${o.label} (retenue)` : o.label)),
          )
        : null,
      decision.outcome
        ? h(
            'p',
            {},
            h('strong', {}, 'Décision : '),
            `${decision.outcome} — ${resourceName(decision.decidedById)}, le ${formatDate(decision.decidedAt?.slice(0, 10))}`,
          )
        : null,
      decision.deferredUntil ? h('p', {}, `À réexaminer le ${formatDate(decision.deferredUntil)}`) : null,
      h(
        'div',
        { class: 'toolbar' },
        button({ label: 'Historique des versions', onClick: () => on.history(decision), attrs: { 'data-action': 'decision-history' } }),
        docsHref
          ? h(
              'a',
              {
                class: 'btn btn--secondary',
                href: docsHref,
                'data-action': 'linked-documents',
                'aria-label': `Documents liés à la décision ${decision.subject}`,
              },
              'Documents liés',
            )
          : null,
        contextual,
        can.decide && !locked
          ? button({ label: 'Décider', variant: 'primary', onClick: () => on.decide(decision), attrs: { 'data-action': 'decide' } })
          : null,
        can.manage && !locked
          ? button({ label: 'Modifier', onClick: () => on.edit(decision), attrs: { 'data-action': 'edit-decision' } })
          : null,
        can.manage && locked && !decision.supersededById
          ? button({ label: 'Nouvelle version', onClick: () => on.newVersion(decision), attrs: { 'data-action': 'new-version' } })
          : null,
        can.manage && !locked
          ? button({
              label: 'Supprimer',
              variant: 'danger',
              onClick: () => on.remove(decision),
              attrs: { 'data-action': 'delete-decision' },
            })
          : null,
      ),
    ),
  );
}
