import { h } from '../../core/dom.js';
import { button } from '../components/button.js';
import { decisionCard } from '../components/decision-card.js';
import { field, governanceForm, lines, optional, resourceOptions, selectField, textareaField } from '../components/governance-fields.js';
import { DECISION_STATUSES } from '../../modules/governance/decision-service.js';
import { confirmDialog, formatDate } from './page-helpers.js';

function openDecisionForm({ decision, onSubmit }) {
  return governanceForm({
    title: decision ? 'Modifier la décision' : 'Nouvelle décision à prendre',
    submitLabel: decision ? 'Enregistrer' : 'Créer',
    fields: [
      field({ label: 'Sujet', name: 'subject', value: decision?.subject ?? '', required: true, autocomplete: 'off' }),
      textareaField({ label: 'Contexte', name: 'context', value: decision?.context ?? '' }),
      textareaField({
        label: 'Options',
        name: 'options',
        value: (decision?.options ?? []).map((o) => o.label).join('\n'),
        hint: 'Une option par ligne.',
      }),
    ],
    onSubmit: (v) => {
      const labels = lines(v.options);
      const existing = decision?.options ?? [];
      return onSubmit({
        subject: v.subject,
        context: optional(v.context),
        options: labels.map((label, i) => (existing[i]?.label === label ? existing[i] : { label })),
      });
    },
  });
}

/** Saisie de l'issue : approuvée, rejetée ou reportée (le décideur est une personne du référentiel). */
export function openDecideForm({ decision, resources, onSubmit }) {
  return governanceForm({
    title: `Décider : ${decision.subject}`,
    submitLabel: 'Enregistrer la décision',
    intro: 'Une décision approuvée ou rejetée ne pourra plus être modifiée : seule une nouvelle version pourra la remplacer.',
    fields: [
      selectField({
        label: 'Issue',
        name: 'outcome',
        required: true,
        options: DECISION_STATUSES.filter((s) => s.code !== 'pending').map((s) => ({ value: s.code, label: s.label })),
      }),
      textareaField({ label: 'Décision prise', name: 'text', rows: 2 }),
      selectField({ label: 'Décideur', name: 'decidedById', options: resourceOptions(resources), empty: 'Choisir…' }),
      ...(decision.options?.length
        ? [
            selectField({
              label: 'Option retenue',
              name: 'chosenOptionId',
              empty: '—',
              options: decision.options.map((o) => ({ value: o.id, label: o.label })),
            }),
          ]
        : []),
      field({ label: 'Reportée jusqu’au', name: 'deferredUntil', type: 'date', value: decision.deferredUntil ?? '' }),
    ],
    onSubmit: (v) =>
      onSubmit({
        outcome: v.outcome,
        text: v.text,
        decidedById: optional(v.decidedById),
        chosenOptionId: optional(v.chosenOptionId),
        deferredUntil: v.outcome === 'deferred' ? optional(v.deferredUntil) : undefined,
      }),
  });
}

export function createDecisionsView({ decisions }) {
  return async function decisionsView(env) {
    const filter = new URLSearchParams(globalThis.location?.hash?.split('?')[1] ?? '').get('statut') ?? '';
    const all = await decisions.list(env.projectId);
    const list = filter ? all.filter((d) => d.status === filter) : all;
    const can = { manage: env.can('decisions.manage'), decide: env.can('decisions.decide') };
    const on = {
      edit: (decision) =>
        openDecisionForm({
          decision,
          onSubmit: env.submit((input) => decisions.update(env.projectId, decision.id, input), 'Décision mise à jour.'),
        }),
      decide: (decision) =>
        openDecideForm({
          decision,
          resources: env.resources,
          onSubmit: env.submit((input) => decisions.decide(env.projectId, decision.id, input), 'Décision enregistrée.'),
        }),
      newVersion: (decision) =>
        confirmDialog({
          title: 'Nouvelle version',
          message: `Créer une nouvelle version en attente de « ${decision.subject} » ? La version actuelle reste figée.`,
          confirmLabel: 'Créer la version',
          onConfirm: async () => {
            await decisions.newVersion(env.projectId, decision.id);
            await env.reload();
          },
        }),
      remove: (decision) =>
        confirmDialog({
          title: 'Supprimer la décision',
          message: `Supprimer « ${decision.subject} » ?`,
          confirmLabel: 'Supprimer',
          danger: true,
          onConfirm: async () => {
            await decisions.remove(env.projectId, decision.id);
            await env.reload();
          },
        }),
      history: async (decision) => {
        const versions = await decisions.history(env.projectId, decision.id);
        confirmDialog({
          title: `Versions de « ${decision.subject} »`,
          message: versions
            .map(
              (v) =>
                `Version ${v.version ?? 1} : ${DECISION_STATUSES.find((s) => s.code === v.status)?.label}${v.outcome ? ` — ${v.outcome}` : ''} (${formatDate(v.createdAt?.slice(0, 10))})`,
            )
            .join(' | '),
          confirmLabel: 'Fermer',
          onConfirm: async () => {},
        });
      },
    };
    return h(
      'div',
      { class: 'stack' },
      h(
        'div',
        { class: 'toolbar' },
        can.manage
          ? button({
              label: 'Nouvelle décision',
              variant: 'primary',
              icon: 'decision',
              attrs: { 'data-action': 'new-decision' },
              onClick: () =>
                openDecisionForm({ onSubmit: env.submit((input) => decisions.create(env.projectId, input), 'Décision créée.') }),
            })
          : null,
      ),
      list.length
        ? h(
            'div',
            { class: 'stack', 'data-role': 'decision-list' },
            ...list.map((decision) =>
              decisionCard({
                decision,
                resourceName: env.resourceName,
                can,
                on,
                docsHref: env.docsHref?.('decision', decision.id) ?? null,
                contextual: env.contextual?.('decision', decision.id, decision.subject, env.projectId) ?? null,
              }),
            ),
          )
        : h('p', { class: 'empty' }, 'Aucune décision enregistrée.'),
    );
  };
}
