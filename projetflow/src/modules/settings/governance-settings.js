import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from '../../ui/components/button.js';
import { card } from '../../ui/components/card.js';
import { field } from '../../ui/components/field.js';
import { selectField, textareaField } from '../../ui/components/governance-fields.js';
import { dataError, loadingBlock } from '../../ui/pages/page-helpers.js';

const toLines = (scale) => scale.map((s) => s.label).join('\n');
const parseScale = (text) =>
  String(text)
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean)
    .map((label, i) => ({ level: i + 1, label }));
const parseLevels = (text) =>
  String(text)
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [code, label, min] = line.split('|').map((p) => p.trim());
      return { code, label, min: Number(min) };
    });

/** Réglages de gouvernance (Administrateur) : échelles, niveaux de criticité, niveau d'alerte, délais. */
export function createGovernanceSettingsView({ settings, notifier, router }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Réglages de la gouvernance'), host);

    async function refresh() {
      try {
        host.replaceChildren(formCard(await settings.get()));
      } catch (error) {
        host.replaceChildren(dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    function formCard(m) {
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const form = h(
        'form',
        {
          class: 'stack',
          novalidate: true,
          onSubmit: async (event) => {
            event.preventDefault();
            error.hidden = true;
            const v = Object.fromEntries([...form.elements].filter((el) => el.name).map((el) => [el.name, el.value]));
            try {
              await settings.save({
                probability: parseScale(v.probability),
                impact: parseScale(v.impact),
                levels: parseLevels(v.levels),
                alertLevel: v.alertLevel,
                alerts: {
                  pendingDecisionDays: Number(v.pendingDecisionDays),
                  actionDueSoonDays: Number(v.actionDueSoonDays),
                  changeStalledDays: Number(v.changeStalledDays),
                },
              });
              notifier.notify({ level: 'success', message: 'Réglages de gouvernance enregistrés.' });
              await refresh();
            } catch (e) {
              error.textContent = toUserMessage(e);
              error.hidden = false;
            }
          },
        },
        textareaField({
          label: 'Échelle de probabilité',
          name: 'probability',
          value: toLines(m.probability),
          rows: 5,
          hint: 'Un libellé par ligne, du plus faible au plus fort (2 à 7 niveaux).',
        }),
        textareaField({
          label: 'Échelle d’impact',
          name: 'impact',
          value: toLines(m.impact),
          rows: 5,
          hint: 'Un libellé par ligne, du plus faible au plus fort (2 à 7 niveaux).',
        }),
        textareaField({
          label: 'Niveaux de criticité',
          name: 'levels',
          value: m.levels.map((l) => `${l.code} | ${l.label} | ${l.min}`).join('\n'),
          rows: 5,
          hint: 'Une ligne par niveau : code | libellé | seuil minimal. Le premier seuil vaut 1 ; criticité = probabilité × impact.',
        }),
        selectField({
          label: 'Niveau déclenchant une alerte',
          name: 'alertLevel',
          value: m.alertLevel,
          options: m.levels.map((l) => ({ value: l.code, label: l.label })),
        }),
        field({
          label: 'Décision en attente : alerte après (jours)',
          name: 'pendingDecisionDays',
          type: 'number',
          value: String(m.alerts.pendingDecisionDays),
        }),
        field({
          label: 'Action : « échéance proche » (jours)',
          name: 'actionDueSoonDays',
          type: 'number',
          value: String(m.alerts.actionDueSoonDays),
        }),
        field({
          label: 'Demande de changement : alerte après (jours)',
          name: 'changeStalledDays',
          type: 'number',
          value: String(m.alerts.changeStalledDays),
        }),
        error,
        button({ label: 'Enregistrer', variant: 'primary', type: 'submit' }),
      );
      return card({ title: 'Matrice de risques et alertes', children: [form] });
    }

    refresh();
    return root;
  };
}
