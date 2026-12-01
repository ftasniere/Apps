/** Onglet « Météo » de la fiche projet : carte globale, une carte par dimension, et les boutons de mise à jour, de génération et d'historique. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from './alert.js';
import { dimensionCard, weatherCard } from './weather-card.js';
import { loadingBlock } from '../pages/page-helpers.js';

export function weatherProjectTab({ weather, auth, projectId }) {
  const host = h('div', { class: 'stack' }, loadingBlock());
  (async () => {
    try {
      const current = await weather.weather.current(projectId);
      const previous = current?.previousWeatherId ? await weather.weather.get(current.previousWeatherId).catch(() => null) : null;
      replace(
        host,
        h(
          'div',
          { class: 'toolbar' },
          auth.can('weather.create')
            ? h(
                'a',
                { class: 'btn btn--primary', href: `#/meteo/${projectId}/nouvelle`, 'data-action': 'update-weather' },
                'Mettre à jour la météo',
              )
            : null,
          auth.can('weather.generate')
            ? h(
                'a',
                { class: 'btn btn--secondary', href: `#/meteo/${projectId}/presentation`, 'data-action': 'generate-weather-pptx' },
                'Générer PowerPoint',
              )
            : null,
          h('a', { class: 'btn btn--secondary', href: `#/meteo/${projectId}/historique`, 'data-action': 'weather-history' }, 'Historique'),
          h('a', { class: 'btn btn--secondary', href: `#/meteo/${projectId}` }, 'Tableau de bord météo'),
        ),
        current?.state === 'draft'
          ? alert({ level: 'warning', message: 'Cette météo est un brouillon : elle n’est pas encore validée.' })
          : null,
        weatherCard({ weather: current, previous }),
        current ? h('div', { class: 'weather-grid' }, ...current.dimensions.map((d) => dimensionCard(d))) : null,
      );
    } catch (error) {
      replace(host, alert({ level: 'error', message: toUserMessage(error) }));
    }
  })();
  return host;
}
