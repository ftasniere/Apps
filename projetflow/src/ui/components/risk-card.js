import { h } from '../../core/dom.js';
import { badge } from './badge.js';
import { button } from './button.js';
import { RISK_STATUSES, STRATEGIES, ACTION_STATUSES, KINDS } from '../../modules/governance/risk-model.js';
import { formatDate } from '../pages/page-helpers.js';

const TONE = { low: 'success', medium: 'info', high: 'warning', critical: 'danger' };
const label = (list, code) => list.find((i) => i.code === code)?.label ?? code ?? '—';

/** Badge de niveau : libellé + score (jamais la couleur seule). */
export const levelBadge = (level, score) => badge({ label: `${level.label} (${score})`, tone: TONE[level.code] ?? 'neutral' });

/**
 * Carte d'un risque ou d'une opportunité. Les boutons n'apparaissent que si `can` les autorise
 * (le service revérifie toujours le droit).
 */
export function riskCard({ risk, ownerName, resourceName, can, on, docsHref = null, contextual = null }) {
  const closed = risk.status === 'closed';
  const actions = risk.actions ?? [];
  return h(
    'article',
    { class: 'card risk-card', 'data-risk': risk.id, 'data-entity': `risk:${risk.id}`, 'aria-label': risk.title },
    h(
      'div',
      { class: 'card__body stack' },
      h('h3', { class: 'card__title' }, risk.title),
      h(
        'p',
        { class: 'toolbar' },
        badge({ label: label(KINDS, risk.kind), tone: risk.kind === 'opportunity' ? 'success' : 'neutral' }),
        levelBadge(risk.level, risk.criticality),
        badge({ label: label(RISK_STATUSES, risk.status), tone: closed ? 'neutral' : 'info' }),
      ),
      h(
        'dl',
        { class: 'meta' },
        h('dt', {}, 'Probabilité × impact'),
        h('dd', {}, `${risk.probability} × ${risk.impact}`),
        h('dt', {}, 'Stratégie'),
        h('dd', {}, risk.strategy ? label(STRATEGIES, risk.strategy) : '—'),
        h('dt', {}, 'Responsable'),
        h('dd', {}, ownerName ?? '—'),
        h('dt', {}, 'Prochaine revue'),
        h('dd', {}, formatDate(risk.reviewDate)),
        closed ? h('dt', {}, 'Motif de clôture') : null,
        closed ? h('dd', {}, risk.closureReason) : null,
      ),
      risk.description ? h('p', {}, risk.description) : null,
      risk.response ? h('p', {}, h('strong', {}, 'Réponse : '), risk.response) : null,
      actions.length
        ? h(
            'ul',
            { class: 'stack', 'aria-label': `Actions du risque ${risk.title}` },
            ...actions.map((a) =>
              h(
                'li',
                { 'data-action-id': a.id },
                `${a.title} — ${resourceName(a.ownerId)}, échéance ${formatDate(a.dueDate)} (${label(ACTION_STATUSES, a.status)})`,
                can.manage && !closed
                  ? button({
                      label: 'Modifier',
                      variant: 'ghost',
                      onClick: () => on.editAction(risk, a),
                      attrs: { 'aria-label': `Modifier l’action ${a.title}` },
                    })
                  : null,
              ),
            ),
          )
        : h('p', { class: 'empty' }, 'Aucune action.'),
      docsHref
        ? h(
            'p',
            {},
            h(
              'a',
              { href: docsHref, 'data-action': 'linked-documents', 'aria-label': `Documents liés au risque ${risk.title}` },
              'Documents liés',
            ),
          )
        : null,
      contextual ? h('div', { class: 'toolbar' }, contextual) : null,
      can.manage
        ? h(
            'div',
            { class: 'toolbar' },
            !closed ? button({ label: 'Modifier', onClick: () => on.edit(risk), attrs: { 'data-action': 'edit-risk' } }) : null,
            !closed
              ? button({ label: 'Ajouter une action', onClick: () => on.addAction(risk), attrs: { 'data-action': 'add-action' } })
              : null,
            !closed ? button({ label: 'Clore', onClick: () => on.close(risk), attrs: { 'data-action': 'close-risk' } }) : null,
            closed ? button({ label: 'Rouvrir', onClick: () => on.reopen(risk), attrs: { 'data-action': 'reopen-risk' } }) : null,
            button({ label: 'Supprimer', variant: 'danger', onClick: () => on.remove(risk), attrs: { 'data-action': 'delete-risk' } }),
          )
        : null,
    ),
  );
}
