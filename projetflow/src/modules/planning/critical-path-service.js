/**
 * Méthode du chemin critique (CPM) sur un réseau de tâches et de jalons : dates au plus tôt / au plus tard, marges totales.
 * Liens FS/SS/FF/SF avec décalage (jours ouvrés), contraintes (début au plus tôt, fin au plus tard, début impératif).
 * Fonctions pures, complexité O(tâches + liens), aucune récursion.
 */
import { toDay } from './calendar.js';
import { buildGraph, findCycle } from './dependency-service.js';

/** Date de début au plus tôt imposée à `node` par le lien `edge` depuis son prédécesseur `pred` (jours d'époque). */
export function earliestStartFrom(edge, pred, node, calendar) {
  const zero = node.durationDays === 0;
  switch (edge.type) {
    case 'SS':
      return calendar.shift(pred.es, edge.lag);
    case 'FF': {
      const end = calendar.shift(pred.ef, edge.lag);
      return zero ? end : calendar.startFromEnd(end, node.durationDays);
    }
    case 'SF': {
      const end = calendar.shift(pred.es, edge.lag);
      return zero ? end : calendar.startFromEnd(end, node.durationDays);
    }
    default: // FS : le successeur commence le jour ouvré suivant (même jour pour un jalon)
      return calendar.shift(pred.ef, edge.lag + (zero ? 0 : 1));
  }
}

/**
 * @param {{ nodes: object[], calendar: object, projectStart: number, deadline?: number }} input
 *   nœud : { id, durationDays, mode, start?, constraint?, dependencies } (jalon : durationDays 0, `start` = date si manuel)
 * @returns {{ ok: true, items: Map<string, object>, start: number|null, finish: number|null, durationDays: number, criticalIds: string[] }
 *   | { ok: false, error: { code: 'cycle', cycle: string[] } }}
 */
export function computeCriticalPath({ nodes, calendar, projectStart, deadline }) {
  const active = nodes.filter((n) => !n.deletedAt);
  const graph = buildGraph(active);
  if (!graph.order) return { ok: false, error: { code: 'cycle', cycle: findCycle(active) } };
  if (!active.length) return { ok: true, items: new Map(), start: null, finish: null, durationDays: 0, criticalIds: [] };

  const base = calendar.nextWorking(projectStart);
  const items = new Map();

  // Passe avant : dates au plus tôt
  for (const id of graph.order) {
    const node = graph.byId.get(id);
    const duration = node.durationDays ?? 0;
    const constraint = node.constraint;
    let es;
    if (node.mode === 'manual' && node.start) es = calendar.nextWorking(toDay(node.start));
    else if (constraint?.type === 'mso' && constraint.date) es = calendar.nextWorking(toDay(constraint.date));
    else {
      es = base;
      for (const edge of graph.preds.get(id))
        es = Math.max(es, earliestStartFrom(edge, items.get(edge.id), { durationDays: duration }, calendar));
      if (constraint?.type === 'snet' && constraint.date) es = Math.max(es, calendar.nextWorking(toDay(constraint.date)));
    }
    items.set(id, {
      es,
      ef: duration === 0 ? es : calendar.endFromStart(es, duration),
      duration,
      fixed: constraint?.type === 'mso' && Boolean(constraint.date),
    });
  }

  let start = Infinity;
  let finish = -Infinity;
  for (const item of items.values()) {
    start = Math.min(start, item.es);
    finish = Math.max(finish, item.ef);
  }
  const terminal = deadline === undefined ? finish : calendar.prevWorking(deadline);

  // Passe arrière : dates au plus tard
  for (let i = graph.order.length - 1; i >= 0; i -= 1) {
    const id = graph.order[i];
    const node = graph.byId.get(id);
    const item = items.get(id);
    const successors = graph.succs.get(id);
    let lf = successors.length ? Infinity : terminal;
    for (const edge of successors) {
      const next = items.get(edge.id);
      const nextZero = next.duration === 0;
      let candidate;
      switch (edge.type) {
        case 'SS':
          candidate = calendar.shift(next.ls, -edge.lag);
          candidate = item.duration === 0 ? candidate : calendar.endFromStart(candidate, item.duration);
          break;
        case 'FF':
          candidate = calendar.shift(next.lf, -edge.lag);
          break;
        case 'SF':
          candidate = calendar.shift(next.lf, -edge.lag);
          candidate = item.duration === 0 ? candidate : calendar.endFromStart(candidate, item.duration);
          break;
        default:
          candidate = calendar.shift(next.ls, -(edge.lag + (nextZero ? 0 : 1)));
      }
      lf = Math.min(lf, candidate);
    }
    const constraint = node.constraint;
    if (constraint?.type === 'fnlt' && constraint.date) lf = Math.min(lf, calendar.prevWorking(toDay(constraint.date)));
    if (item.fixed) lf = item.ef; // début impératif : aucune marge
    item.lf = lf;
    item.ls = item.fixed ? item.es : item.duration === 0 ? lf : calendar.startFromEnd(lf, item.duration);
    item.totalFloat = calendar.diff(item.es, item.ls);
    item.critical = item.totalFloat <= 0;
  }

  const index = new Map(graph.order.map((id, i) => [id, i]));
  const criticalIds = graph.order
    .filter((id) => items.get(id).critical)
    .sort((a, b) => items.get(a).es - items.get(b).es || items.get(a).ef - items.get(b).ef || index.get(a) - index.get(b));

  return { ok: true, items, start, finish, durationDays: calendar.countWorking(start, finish), criticalIds };
}
