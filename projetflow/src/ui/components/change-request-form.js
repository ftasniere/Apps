import { h } from '../../core/dom.js';
import { field, governanceForm, intOrUndefined, optional, resourceOptions, selectField, textareaField } from './governance-fields.js';
import { DIMENSIONS, IMPACT_LEVELS } from '../../modules/governance/change-request-service.js';
import { parseAmount, toDecimal } from '../../modules/projects/project-model.js';

const LEVEL_LABEL = { none: 'Aucun impact', low: 'Faible', medium: 'Moyen', high: 'Élevé' };
export const levelLabel = (level) => LEVEL_LABEL[level] ?? level;

/** Création / modification d'une demande de changement. */
export function openChangeForm({ change, resources, onSubmit }) {
  return governanceForm({
    title: change ? 'Modifier la demande de changement' : 'Nouvelle demande de changement',
    submitLabel: change ? 'Enregistrer' : 'Créer',
    fields: [
      field({ label: 'Titre', name: 'title', value: change?.title ?? '', required: true, autocomplete: 'off' }),
      textareaField({ label: 'Description du changement', name: 'description', value: change?.description ?? '' }),
      textareaField({ label: 'Justification', name: 'reason', value: change?.reason ?? '' }),
      selectField({
        label: 'Demandeur',
        name: 'requestedById',
        options: resourceOptions(resources),
        value: change?.requestedById,
        empty: '—',
      }),
    ],
    onSubmit: (v) =>
      onSubmit({
        title: v.title,
        description: optional(v.description),
        reason: optional(v.reason),
        requestedById: optional(v.requestedById),
      }),
  });
}

/** Analyse d'impact : cinq dimensions (périmètre, planning, budget, risques, qualité). */
export function openEvaluationForm({ change, onSubmit }) {
  const ev = change.evaluation ?? {};
  const fields = DIMENSIONS.flatMap(({ code, label }) => {
    const d = ev[code] ?? {};
    return [
      h('h3', {}, label),
      selectField({
        label: `${label} : niveau d’impact`,
        name: `${code}.level`,
        value: d.level ?? 'none',
        options: IMPACT_LEVELS.map((l) => ({ value: l, label: levelLabel(l) })),
      }),
      textareaField({ label: `${label} : description de l’impact`, name: `${code}.description`, value: d.description ?? '', rows: 2 }),
      ...(code === 'schedule'
        ? [field({ label: 'Planning : jours de décalage', name: 'schedule.days', type: 'number', value: String(d.days ?? '') })]
        : []),
      ...(code === 'budget'
        ? [
            field({
              label: 'Budget : surcoût (négatif = économie)',
              name: 'budget.amount',
              value: d.amountMinor === undefined ? '' : toDecimal(d.amountMinor),
            }),
            field({ label: 'Budget : devise', name: 'budget.currency', value: d.currency ?? 'EUR' }),
          ]
        : []),
    ];
  });
  return governanceForm({
    title: `Analyse d’impact : ${change.title}`,
    intro: 'Renseignez les cinq dimensions. Une demande doit être évaluée avant toute décision.',
    submitLabel: 'Enregistrer l’évaluation',
    fields,
    onSubmit: (v) => {
      const evaluation = Object.fromEntries(
        DIMENSIONS.map(({ code }) => {
          const dim = {
            level: v[`${code}.level`],
            ...(optional(v[`${code}.description`]) ? { description: v[`${code}.description`] } : {}),
          };
          if (code === 'schedule' && intOrUndefined(v['schedule.days']) !== undefined) dim.days = intOrUndefined(v['schedule.days']);
          if (code === 'budget' && v['budget.amount'] !== '') {
            const negative = String(v['budget.amount']).trim().startsWith('-');
            const parsed = parseAmount(String(v['budget.amount']).replace('-', ''));
            dim.amountMinor = Number.isNaN(parsed) ? Number.NaN : negative ? -parsed : parsed;
            dim.currency = String(v['budget.currency']).trim().toUpperCase();
          }
          return [code, dim];
        }),
      );
      return onSubmit(evaluation);
    },
  });
}
