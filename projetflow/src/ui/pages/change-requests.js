import { h } from '../../core/dom.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { openChangeForm, openEvaluationForm, levelLabel } from '../components/change-request-form.js';
import { field, governanceForm, optional, resourceOptions, selectField, textareaField } from '../components/governance-fields.js';
import { CHANGE_STATUSES, DIMENSIONS, canDecide, impactSummary } from '../../modules/governance/change-request-service.js';
import { formatMoney } from '../../modules/projects/project-model.js';
import { confirmDialog, formatDate } from './page-helpers.js';

const TONE = {
  draft: 'neutral',
  submitted: 'info',
  evaluated: 'info',
  approved: 'success',
  rejected: 'danger',
  deferred: 'warning',
  cancelled: 'neutral',
};
const IMPACT_TONE = { none: 'success', low: 'success', medium: 'warning', high: 'danger' };

function openChangeDecisionForm({ change, resources, onSubmit }) {
  return governanceForm({
    title: `Décision sur la demande : ${change.title}`,
    submitLabel: 'Enregistrer la décision',
    intro: 'Une demande approuvée documente l’impact : elle ne modifie pas automatiquement le planning ni le budget du projet.',
    fields: [
      selectField({
        label: 'Issue',
        name: 'outcome',
        required: true,
        options: [
          { value: 'approved', label: 'Approuvée' },
          { value: 'rejected', label: 'Rejetée' },
          { value: 'deferred', label: 'Reportée' },
        ],
      }),
      textareaField({ label: 'Décision prise', name: 'text', rows: 2 }),
      selectField({ label: 'Décideur', name: 'decidedById', options: resourceOptions(resources), empty: 'Choisir…' }),
      field({ label: 'Reportée jusqu’au', name: 'deferredUntil', type: 'date' }),
    ],
    onSubmit: (v) =>
      onSubmit({
        outcome: v.outcome,
        text: v.text,
        decidedById: optional(v.decidedById),
        deferredUntil: v.outcome === 'deferred' ? optional(v.deferredUntil) : undefined,
      }),
  });
}

export function createChangeRequestsView({ changes }) {
  return async function changeRequestsView(env) {
    const list = await changes.list(env.projectId);
    const manage = env.can('decisions.manage');
    const decide = env.can('decisions.decide');
    const confirm = (title, message, confirmLabel, task, reasonLabel) =>
      confirmDialog({
        title,
        message,
        confirmLabel,
        reasonLabel,
        onConfirm: async (reason) => {
          await task(reason);
          await env.reload();
        },
      });

    const card = (c) => {
      const status = CHANGE_STATUSES.find((s) => s.code === c.status);
      const open = !['approved', 'rejected', 'cancelled'].includes(c.status);
      const summary = impactSummary(c.evaluation);
      return h(
        'article',
        { class: 'card change-card', 'data-change': c.id, 'aria-label': c.title },
        h(
          'div',
          { class: 'card__body stack' },
          h('h3', { class: 'card__title' }, c.title),
          h(
            'p',
            { class: 'toolbar' },
            badge({ label: status?.label ?? c.status, tone: TONE[c.status] }),
            c.evaluation
              ? badge({ label: `Impact : ${levelLabel(summary.level)}`, tone: IMPACT_TONE[summary.level] })
              : badge({ label: 'Non évaluée', tone: 'warning' }),
          ),
          c.description ? h('p', {}, c.description) : null,
          c.reason ? h('p', {}, h('strong', {}, 'Justification : '), c.reason) : null,
          c.evaluation
            ? h(
                'ul',
                { 'aria-label': 'Analyse d’impact' },
                ...DIMENSIONS.map((d) => {
                  const dim = c.evaluation[d.code];
                  return h('li', {}, `${d.label} : ${levelLabel(dim?.level)}${dim?.description ? ` — ${dim.description}` : ''}`);
                }),
                summary.days ? h('li', {}, `Décalage : ${summary.days} jour(s)`) : null,
                summary.amountMinor
                  ? h('li', {}, `Budget : ${formatMoney({ amountMinor: summary.amountMinor, currency: summary.currency })}`)
                  : null,
              )
            : null,
          c.decisionId ? h('p', {}, `Décision liée enregistrée le ${formatDate(c.decisionDate)}.`) : null,
          h(
            'div',
            { class: 'toolbar' },
            manage && open
              ? button({
                  label: 'Modifier',
                  onClick: () =>
                    openChangeForm({
                      change: c,
                      resources: env.resources,
                      onSubmit: env.submit((i) => changes.update(env.projectId, c.id, i), 'Demande mise à jour.'),
                    }),
                  attrs: { 'data-action': 'edit-change' },
                })
              : null,
            manage && c.status === 'draft'
              ? button({
                  label: 'Soumettre',
                  variant: 'primary',
                  onClick: env.act(() => changes.submit(env.projectId, c.id), 'Demande soumise.'),
                  attrs: { 'data-action': 'submit-change' },
                })
              : null,
            manage && ['submitted', 'evaluated', 'deferred'].includes(c.status)
              ? button({
                  label: 'Évaluer l’impact',
                  onClick: () =>
                    openEvaluationForm({
                      change: c,
                      onSubmit: env.submit((e) => changes.evaluate(env.projectId, c.id, e), 'Analyse d’impact enregistrée.'),
                    }),
                  attrs: { 'data-action': 'evaluate-change' },
                })
              : null,
            decide && canDecide(c)
              ? button({
                  label: 'Décider',
                  variant: 'primary',
                  onClick: () =>
                    openChangeDecisionForm({
                      change: c,
                      resources: env.resources,
                      onSubmit: env.submit((i) => changes.decide(env.projectId, c.id, i), 'Décision enregistrée.'),
                    }),
                  attrs: { 'data-action': 'decide-change' },
                })
              : null,
            manage && open
              ? button({
                  label: 'Annuler la demande',
                  variant: 'danger',
                  onClick: () =>
                    confirm(
                      'Annuler la demande',
                      `Annuler « ${c.title} » ?`,
                      'Annuler la demande',
                      (reason) => changes.cancel(env.projectId, c.id, reason),
                      'Motif (obligatoire)',
                    ),
                  attrs: { 'data-action': 'cancel-change' },
                })
              : null,
          ),
        ),
      );
    };

    return h(
      'div',
      { class: 'stack' },
      manage
        ? button({
            label: 'Nouvelle demande de changement',
            variant: 'primary',
            attrs: { 'data-action': 'new-change' },
            onClick: () =>
              openChangeForm({ resources: env.resources, onSubmit: env.submit((i) => changes.create(env.projectId, i), 'Demande créée.') }),
          })
        : null,
      list.length
        ? h('div', { class: 'stack', 'data-role': 'change-list' }, ...list.map(card))
        : h('p', { class: 'empty' }, 'Aucune demande de changement.'),
    );
  };
}
