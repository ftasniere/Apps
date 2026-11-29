/** Règles de la météo (Administrateur) : règle du statut global et seuils par dimension. Valeurs par défaut en code, réglages dans les données. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { DEFAULT_THRESHOLDS } from '../../modules/weather/weather-rules.js';
import { DIMENSIONS, labelOf } from '../../modules/weather/weather-model.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { field } from '../components/governance-fields.js';
import { dataError, loadingBlock } from './page-helpers.js';

const KEY_LABELS = {
  amberLateTasks: 'Orange : tâches ou jalons en retard (au moins)',
  redLateTasks: 'Rouge : tâches ou jalons en retard (au moins)',
  amberProgressGap: 'Orange : écart d’avancement (points)',
  redProgressGap: 'Rouge : écart d’avancement (points)',
  redOverdueDays: 'Rouge : fin prévue dépassée de plus de (jours)',
  amberSpentPercent: 'Orange : budget consommé (% du prévu)',
  redSpentPercent: 'Rouge : budget consommé (% du prévu)',
  amberCommittedPercent: 'Orange : budget engagé (% du prévu)',
  redCommittedPercent: 'Rouge : budget engagé (% du prévu)',
  criticalCriticality: 'Risque critique : criticité à partir de',
  highCriticality: 'Risque élevé : criticité à partir de',
  amberOverdueActions: 'Orange : actions de risque en retard (au moins)',
  redOverdueActions: 'Rouge : actions de risque en retard (au moins)',
  amberPending: 'Orange : décisions en attente (au moins)',
  redPending: 'Rouge : décisions en attente (au moins)',
  amberAgeDays: 'Orange : ancienneté d’une décision en attente (jours)',
  redAgeDays: 'Rouge : ancienneté d’une décision en attente (jours)',
  amberLate: 'Orange : communications en retard (au moins)',
  redLate: 'Rouge : communications en retard (au moins)',
  amberCoverage: 'Orange : couverture inférieure à (%)',
  redCoverage: 'Rouge : couverture inférieure à (%)',
  amberAtRisk: 'Orange : parties prenantes clés réservées ou opposées (au moins)',
  redAtRisk: 'Rouge : parties prenantes clés réservées ou opposées (au moins)',
  capacityDays: 'Capacité par personne (jours restants)',
  amberOverloaded: 'Orange : personnes en surcharge (au moins)',
  redOverloaded: 'Rouge : personnes en surcharge (au moins)',
};

export function createWeatherSettingsPage({ weather, notifier, router }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    async function load() {
      try {
        const cfg = await weather.weather.settings();
        const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
        const checkbox = (label, name, checked) =>
          h('div', { class: 'field' }, h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name, checked }), ` ${label}`));
        const form = h(
          'form',
          {
            class: 'stack',
            novalidate: true,
            'aria-label': 'Règles de la météo',
            onSubmit: async (event) => {
              event.preventDefault();
              error.hidden = true;
              const el = form.elements;
              const intOrNull = (v) => (v === '' ? null : Number(v));
              try {
                await weather.weather.saveSettings({
                  globalRule: {
                    redIfAnyRed: el.redIfAnyRed.checked,
                    amberIfAnyAmber: el.amberIfAnyAmber.checked,
                    redIfAmberAtLeast: intOrNull(el.redIfAmberAtLeast.value),
                    amberIfAmberAtLeast: intOrNull(el.amberIfAmberAtLeast.value),
                  },
                  thresholds: Object.fromEntries(
                    Object.entries(DEFAULT_THRESHOLDS).map(([dim, keys]) => [
                      dim,
                      Object.fromEntries(Object.keys(keys).map((k) => [k, Number(el[`${dim}.${k}`].value)])),
                    ]),
                  ),
                });
                notifier.notify({ level: 'success', message: 'Règles de la météo enregistrées.' });
                await load();
              } catch (e) {
                error.textContent = toUserMessage(e);
                error.hidden = false;
              }
            },
          },
          h('h2', {}, 'Statut global'),
          checkbox('Une dimension rouge entraîne un statut global rouge', 'redIfAnyRed', cfg.globalRule.redIfAnyRed),
          checkbox('Une dimension orange entraîne au moins un statut global orange', 'amberIfAnyAmber', cfg.globalRule.amberIfAnyAmber),
          field({
            label: 'Rouge global si au moins N dimensions orange (vide : jamais)',
            name: 'redIfAmberAtLeast',
            type: 'number',
            value: cfg.globalRule.redIfAmberAtLeast ?? '',
          }),
          field({
            label: 'Orange global si au moins N dimensions orange (vide : jamais)',
            name: 'amberIfAmberAtLeast',
            type: 'number',
            value: cfg.globalRule.amberIfAmberAtLeast ?? '',
          }),
          ...Object.entries(DEFAULT_THRESHOLDS).map(([dim, keys]) =>
            h(
              'fieldset',
              { class: 'field' },
              h('legend', { class: 'field__label' }, `Seuils — ${labelOf(DIMENSIONS, dim)}`),
              ...Object.keys(keys).map((k) =>
                field({ label: KEY_LABELS[k] ?? k, name: `${dim}.${k}`, type: 'number', value: String(cfg.thresholds[dim][k]) }),
              ),
            ),
          ),
          error,
          h(
            'div',
            { class: 'toolbar' },
            button({
              label: 'Enregistrer les règles',
              variant: 'primary',
              type: 'submit',
              attrs: { 'data-action': 'save-weather-settings' },
            }),
          ),
        );
        replace(
          host,
          alert({
            level: 'info',
            message:
              'Les statuts proposés suivent ces seuils ; une personne peut les modifier en les justifiant. Périmètre et qualité sont toujours saisis à la main.',
          }),
          form,
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Règles de la météo'), host);
  };
}
