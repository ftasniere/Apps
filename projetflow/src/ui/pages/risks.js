import { h } from '../../core/dom.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { table } from '../components/table.js';
import { riskCard } from '../components/risk-card.js';
import { riskMatrix } from '../components/risk-matrix.js';
import {
  field,
  governanceForm,
  intOrUndefined,
  openActionForm,
  optional,
  resourceOptions,
  selectField,
  textareaField,
} from '../components/governance-fields.js';
import { ACTION_STATUSES, KINDS, strategiesFor } from '../../modules/governance/risk-model.js';
import { confirmDialog, formatDate } from './page-helpers.js';

const scaleOptions = (scale) => scale.map((s) => ({ value: s.level, label: `${s.level} – ${s.label}` }));

function openRiskForm({ risk, matrix, resources, onSubmit }) {
  const kind = risk?.kind ?? 'risk';
  const strategy = () => selectField({ label: 'Stratégie de réponse', name: 'strategy', value: risk?.strategy, empty: '—', options: [] });
  const strategies = h('div', {}, strategy());
  const kindField = selectField({
    label: 'Type',
    name: 'kind',
    value: kind,
    options: KINDS.map((k) => ({ value: k.code, label: k.label })),
  });
  const fillStrategies = (current) => {
    const options = strategiesFor(kindField.querySelector('select').value).map((s) => ({ value: s.code, label: s.label }));
    strategies.replaceChildren(selectField({ label: 'Stratégie de réponse', name: 'strategy', value: current, empty: '—', options }));
  };
  kindField.addEventListener('change', () => fillStrategies(''));
  fillStrategies(risk?.strategy);
  return governanceForm({
    title: risk ? 'Modifier le risque' : 'Nouveau risque ou opportunité',
    submitLabel: risk ? 'Enregistrer' : 'Créer',
    fields: [
      field({ label: 'Titre', name: 'title', value: risk?.title ?? '', required: true, autocomplete: 'off' }),
      kindField,
      textareaField({ label: 'Description', name: 'description', value: risk?.description ?? '' }),
      selectField({
        label: 'Probabilité',
        name: 'probability',
        value: risk?.probability ?? '',
        options: scaleOptions(matrix.probability),
        empty: 'Choisir…',
        required: true,
      }),
      selectField({
        label: 'Impact',
        name: 'impact',
        value: risk?.impact ?? '',
        options: scaleOptions(matrix.impact),
        empty: 'Choisir…',
        required: true,
      }),
      strategies,
      textareaField({ label: 'Plan de réponse', name: 'response', value: risk?.response ?? '', rows: 2 }),
      selectField({ label: 'Responsable', name: 'ownerId', value: risk?.ownerId, options: resourceOptions(resources), empty: '—' }),
      field({ label: 'Prochaine revue', name: 'reviewDate', type: 'date', value: risk?.reviewDate ?? '' }),
    ],
    onSubmit: (v) =>
      onSubmit({
        title: v.title,
        kind: v.kind,
        description: optional(v.description),
        probability: intOrUndefined(v.probability),
        impact: intOrUndefined(v.impact),
        strategy: optional(v.strategy),
        response: optional(v.response),
        ownerId: optional(v.ownerId),
        reviewDate: optional(v.reviewDate),
      }),
  });
}

/** Écran « Risques » : registre, cartes, filtre sur les risques clos. */
export function createRisksView({ risks }) {
  return async function risksView(env) {
    const list = await risks.list(env.projectId);
    const matrix = (await risks.matrix(env.projectId)).matrix;
    const can = { manage: env.can('risks.manage') };
    const on = {
      edit: (risk) =>
        openRiskForm({
          risk,
          matrix,
          resources: env.resources,
          onSubmit: env.submit((input) => risks.update(env.projectId, risk.id, input), 'Risque mis à jour.'),
        }),
      addAction: (risk) =>
        openActionForm({
          resources: env.resources,
          onSubmit: env.submit((input) => risks.addAction(env.projectId, risk.id, input), 'Action ajoutée.'),
        }),
      editAction: (risk, action) =>
        openActionForm({
          action,
          resources: env.resources,
          onSubmit: env.submit((input) => risks.updateAction(env.projectId, risk.id, action.id, input), 'Action mise à jour.'),
        }),
      close: (risk) =>
        confirmDialog({
          title: 'Clore le risque',
          message: `Clore « ${risk.title} » ? Il restera consultable.`,
          confirmLabel: 'Clore',
          reasonLabel: 'Motif de clôture (obligatoire)',
          onConfirm: async (reason) => {
            await risks.close(env.projectId, risk.id, reason);
            await env.reload();
          },
        }),
      reopen: (risk) =>
        confirmDialog({
          title: 'Rouvrir le risque',
          message: `Rouvrir « ${risk.title} » ?`,
          confirmLabel: 'Rouvrir',
          reasonLabel: 'Motif (obligatoire)',
          onConfirm: async (reason) => {
            await risks.reopen(env.projectId, risk.id, reason);
            await env.reload();
          },
        }),
      remove: (risk) =>
        confirmDialog({
          title: 'Supprimer le risque',
          message: `Supprimer « ${risk.title} » ? La suppression est journalisée.`,
          confirmLabel: 'Supprimer',
          danger: true,
          onConfirm: async () => {
            await risks.remove(env.projectId, risk.id);
            await env.reload();
          },
        }),
    };
    return h(
      'div',
      { class: 'stack' },
      h(
        'div',
        { class: 'toolbar' },
        can.manage
          ? button({
              label: 'Nouveau risque',
              variant: 'primary',
              icon: 'risque',
              attrs: { 'data-action': 'new-risk' },
              onClick: () =>
                openRiskForm({
                  matrix,
                  resources: env.resources,
                  onSubmit: env.submit((input) => risks.create(env.projectId, input), 'Risque créé.'),
                }),
            })
          : null,
        badge({ label: `${list.filter((r) => r.status !== 'closed').length} ouvert(s) / ${list.length}` }),
      ),
      list.length
        ? h(
            'div',
            { class: 'stack', 'data-role': 'risk-list' },
            ...list.map((risk) =>
              riskCard({
                risk,
                ownerName: env.resourceName(risk.ownerId),
                resourceName: env.resourceName,
                can,
                on,
                docsHref: env.docsHref?.('risk', risk.id) ?? null,
                contextual: env.contextual?.('risk', risk.id, risk.title, env.projectId) ?? null,
              }),
            ),
          )
        : h('p', { class: 'empty' }, 'Aucun risque enregistré.'),
    );
  };
}

export function createMatrixView({ risks }) {
  return async function matrixView(env) {
    const { matrix, cells } = await risks.matrix(env.projectId);
    return h(
      'div',
      { class: 'stack' },
      riskMatrix({ matrix, cells }),
      h('p', { class: 'field__hint' }, 'Les seuils et les échelles se règlent dans Réglages › Gouvernance (Administrateur).'),
    );
  };
}

export function createActionsView({ risks }) {
  return async function actionsView(env) {
    const actions = await risks.listActions(env.projectId);
    const label = (code) => ACTION_STATUSES.find((s) => s.code === code)?.label ?? code;
    const manage = env.can('risks.manage');
    return h(
      'div',
      { class: 'stack' },
      table({
        caption: 'Plan d’actions des risques',
        emptyText: 'Aucune action.',
        rows: actions,
        columns: [
          { key: 'title', label: 'Action' },
          { key: 'riskTitle', label: 'Risque' },
          { key: 'owner', label: 'Responsable', render: (a) => env.resourceName(a.ownerId) },
          { key: 'dueDate', label: 'Échéance', render: (a) => formatDate(a.dueDate) },
          { key: 'status', label: 'Statut', render: (a) => label(a.status) },
          {
            key: 'actions',
            label: 'Actions',
            render: (a) =>
              manage && !a.riskClosed
                ? button({
                    label: 'Modifier',
                    onClick: () =>
                      openActionForm({
                        action: a,
                        resources: env.resources,
                        onSubmit: env.submit((input) => risks.updateAction(env.projectId, a.riskId, a.id, input), 'Action mise à jour.'),
                      }),
                    attrs: { 'aria-label': `Modifier l’action ${a.title}` },
                  })
                : '—',
          },
        ],
      }),
    );
  };
}
