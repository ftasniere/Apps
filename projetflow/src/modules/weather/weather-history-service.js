/** Historique des météos : liste comparée, série pour le graphique d'évolution et matrice dimensions × périodes. Lecture seule. */
import { DIMENSIONS, compareWeather, scoreOf } from './weather-model.js';

/** @param {{ weather: object }} deps service météo */
export function createWeatherHistoryService(ctx, { weather }) {
  const { auth } = ctx;
  const byPeriod = (list) => [...list].sort((a, b) => a.period.end.localeCompare(b.period.end) || a.createdAt.localeCompare(b.createdAt));
  return {
    /** Météos du projet, la plus récente d'abord, chacune comparée à sa précédente. */
    async history(projectId) {
      auth.assertCan('weather.read');
      const list = await weather.list(projectId);
      const byId = new Map(list.map((w) => [w.id, w]));
      return list.map((w) => ({ ...w, comparison: compareWeather(w, byId.get(w.previousWeatherId) ?? null) }));
    },
    async compare(id, otherId = null) {
      auth.assertCan('weather.read');
      const current = await weather.get(id);
      const previous = otherId
        ? await weather.get(otherId)
        : current.previousWeatherId
          ? await weather.get(current.previousWeatherId).catch(() => null)
          : null;
      return compareWeather(current, previous);
    },
    /** Série chronologique (validées seulement par défaut) : un point par période, score global et par dimension. */
    async series(projectId, { includeDrafts = false, limit = 24 } = {}) {
      auth.assertCan('weather.read');
      const list = byPeriod((await weather.list(projectId)).filter((w) => includeDrafts || w.state === 'validated')).slice(-limit);
      return list.map((w) => ({
        id: w.id,
        period: w.period,
        state: w.state,
        status: w.globalStatus,
        score: scoreOf(w.globalStatus),
        trend: w.globalTrend,
        dimensions: Object.fromEntries(w.dimensions.map((d) => [d.code, d.status])),
        indicators: { progress: w.indicators?.progress?.value ?? null, spent: w.indicators?.budget?.spentPercent ?? null },
      }));
    },
    /** Matrice dimensions × périodes (les plus récentes à droite) pour la vue d'ensemble de l'historique. */
    async matrix(projectId, { limit = 12 } = {}) {
      const points = await this.series(projectId, { includeDrafts: true, limit });
      return {
        periods: points.map((p) => ({ id: p.id, label: p.period.label || p.period.end, state: p.state, status: p.status })),
        rows: DIMENSIONS.map((d) => ({ code: d.code, label: d.label, cells: points.map((p) => p.dimensions[d.code] ?? null) })),
      };
    },
  };
}
