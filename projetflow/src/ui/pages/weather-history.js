/** Historique des météos d'un projet : évolution, matrice dimensions × périodes, liste comparée à la période précédente. */
import { h, replace } from '../../core/dom.js';
import { WEATHER_STATES, labelOf } from '../../modules/weather/weather-model.js';
import { table } from '../components/table.js';
import { statusChip, trendText } from '../components/weather-card.js';
import { weatherMatrix } from '../components/weather-matrix.js';
import { weatherTrendChart } from '../components/weather-trend-chart.js';
import { frDate, weatherNav, weatherProjectSelect } from '../components/weather-ui.js';
import { alert } from '../components/alert.js';
import { dataError, loadingBlock } from './page-helpers.js';

export function createWeatherHistoryPage({ comm, weather, auth, router }) {
  return function render(ctx) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const projectId = ctx.params.projectId;
    (async () => {
      try {
        const [directory, history, series, matrix] = await Promise.all([
          comm.communications.directory(),
          weather.history.history(projectId),
          weather.history.series(projectId, { includeDrafts: true }),
          weather.history.matrix(projectId),
        ]);
        const open = (id) => router.navigate(auth.can('weather.update') ? `/meteo/${projectId}/${id}/modifier` : `/meteo/${projectId}`);
        replace(
          host,
          weatherProjectSelect({
            projects: directory.projects,
            value: projectId,
            onChange: (id) => router.navigate(`/meteo/${id}/historique`),
          }),
          weatherNav(`/meteo/${projectId}/historique`, projectId),
          history.length ? null : alert({ level: 'info', message: 'Ce projet n’a pas encore de météo.' }),
          weatherTrendChart({ series, onOpen: open }),
          h('section', { class: 'stack' }, h('h2', {}, 'Vue d’ensemble'), weatherMatrix({ matrix, onOpen: open })),
          h(
            'section',
            { class: 'stack' },
            h('h2', {}, 'Météos et comparaison avec la période précédente'),
            table({
              caption: 'Historique des météos',
              emptyText: 'Aucune météo.',
              columns: [
                {
                  key: 'period',
                  label: 'Période',
                  render: (w) =>
                    h(
                      'a',
                      { href: `#/meteo/${projectId}/${w.id}/modifier` },
                      w.period.label || `${frDate(w.period.start)} – ${frDate(w.period.end)}`,
                    ),
                },
                { key: 'status', label: 'Statut global', render: (w) => statusChip(w.globalStatus) },
                { key: 'trend', label: 'Tendance', render: (w) => trendText(w.globalTrend) },
                {
                  key: 'changes',
                  label: 'Dimensions modifiées',
                  render: (w) => (w.comparison.hasPrevious ? String(w.comparison.dimensions.filter((d) => d.changed).length) : '—'),
                },
                { key: 'state', label: 'État', render: (w) => labelOf(WEATHER_STATES, w.state) },
                { key: 'approved', label: 'Validée le', render: (w) => frDate(w.approvedAt) },
              ],
              rows: history,
            }),
          ),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    })();
    return h('div', { class: 'stack' }, h('h1', {}, 'Historique des météos'), host);
  };
}
