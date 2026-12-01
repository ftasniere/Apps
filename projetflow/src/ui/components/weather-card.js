/** Cartes météo : pastille de statut (forme + libellé, jamais la couleur seule), carte globale et carte par dimension. */
import { h } from '../../core/dom.js';
import { svg } from '../../core/svg.js';
import { DIMENSIONS, STATUSES, TRENDS, labelOf } from '../../modules/weather/weather-model.js';

const FILL = { green: '#1E8E3E', amber: '#F59E0B', red: '#D93025' };

/** Pastille de statut en SVG inline : cercle (vert), triangle (orange), carré (rouge). Décorative : le libellé est toujours à côté. */
export function statusIcon(status, size = 20) {
  const s = size;
  const shape =
    status === 'amber'
      ? svg('polygon', { points: `${s / 2},2 ${s - 2},${s - 2} 2,${s - 2}`, fill: FILL.amber })
      : status === 'red'
        ? svg('rect', { x: 2, y: 2, width: s - 4, height: s - 4, rx: 2, fill: FILL.red })
        : svg('circle', { cx: s / 2, cy: s / 2, r: s / 2 - 2, fill: FILL.green });
  return svg(
    'svg',
    {
      viewBox: `0 0 ${s} ${s}`,
      width: s,
      height: s,
      'aria-hidden': 'true',
      focusable: 'false',
      class: `weather-icon weather-icon--${status}`,
    },
    shape,
  );
}
export const statusLabel = (status) => labelOf(STATUSES, status);
export const trendText = (code) => {
  const t = TRENDS.find((x) => x.code === code);
  return t ? `${t.symbol} ${t.label}` : '—';
};

/** Statut lisible : pastille + libellé. */
export const statusChip = (status) =>
  h('span', { class: `weather-chip weather-chip--${status}` }, statusIcon(status, 16), h('span', {}, statusLabel(status)));

/**
 * Carte météo globale.
 * @param {{ weather: object|null, title?: string, previous?: object|null }} options
 */
export function weatherCard({ weather, title = 'Météo globale', previous = null }) {
  if (!weather)
    return h(
      'article',
      { class: 'card weather-card', 'aria-label': title, 'data-role': 'weather-card' },
      h(
        'div',
        { class: 'card__body stack' },
        h('h2', { class: 'card__title' }, title),
        h('p', { class: 'muted' }, 'Aucune météo pour ce projet.'),
      ),
    );
  const period = weather.period.label || `${weather.period.start} → ${weather.period.end}`;
  return h(
    'article',
    {
      class: `card weather-card weather-card--${weather.globalStatus}`,
      'aria-label': `${title} : ${statusLabel(weather.globalStatus)}`,
      'data-role': 'weather-card',
      'data-status': weather.globalStatus,
    },
    h(
      'div',
      { class: 'card__body stack' },
      h('h2', { class: 'card__title' }, title),
      h(
        'p',
        { class: 'weather-card__status' },
        statusIcon(weather.globalStatus, 48),
        h('span', { class: 'weather-card__label' }, statusLabel(weather.globalStatus)),
      ),
      h(
        'p',
        {},
        h('strong', {}, 'Tendance : '),
        trendText(weather.globalTrend),
        previous ? h('span', { class: 'muted' }, ` (précédente : ${statusLabel(previous.globalStatus)})`) : null,
      ),
      h('p', { class: 'muted' }, `${period} · ${weather.state === 'validated' ? 'Validée' : 'Brouillon'}`),
      weather.keyMessage ? h('p', {}, weather.keyMessage) : null,
      weather.globalOverride
        ? h('p', { class: 'weather-card__override' }, h('strong', {}, 'Dérogation au calcul : '), weather.globalOverride.justification)
        : null,
    ),
  );
}

/** Carte d'une dimension : statut, tendance, justification et raisons du calcul. */
export function dimensionCard(dimension) {
  const label = labelOf(DIMENSIONS, dimension.code);
  return h(
    'article',
    {
      class: `card weather-dimension weather-dimension--${dimension.status}`,
      'aria-label': `${label} : ${statusLabel(dimension.status)}`,
      'data-dimension': dimension.code,
      'data-status': dimension.status,
    },
    h(
      'div',
      { class: 'card__body stack' },
      h('h3', { class: 'card__title' }, label),
      h(
        'p',
        { class: 'weather-card__status' },
        statusIcon(dimension.status, 24),
        h('span', {}, statusLabel(dimension.status)),
        h('span', { class: 'muted' }, ` · ${trendText(dimension.trend)}`),
      ),
      dimension.justification
        ? h('p', {}, dimension.justification)
        : dimension.reasons?.length
          ? h('p', { class: 'muted' }, dimension.reasons.join(' '))
          : h('p', { class: 'muted' }, 'Aucun écart relevé.'),
      dimension.computedStatus && dimension.computedStatus !== dimension.status
        ? h('p', { class: 'muted' }, `Calcul : ${statusLabel(dimension.computedStatus)} (statut modifié par la personne).`)
        : null,
    ),
  );
}
