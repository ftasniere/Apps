/** Disposition du diagramme PERT : rangs = plus long chemin depuis les nœuds sans prédécesseur (fonction pure). */
import { buildGraph } from './dependency-service.js';

export const NODE_W = 188;
export const NODE_H = 92;
const GAP_X = 56;
const GAP_Y = 24;

/**
 * @param {{ nodes: object[], analysis: { items: Record<string, { es: string, critical: boolean }> }, maxNodes?: number }} input
 * @returns {{ nodes: object[], edges: object[], width: number, height: number, truncated: boolean }}
 */
export function layoutPert({ nodes, analysis, maxNodes = 400 }) {
  const active = nodes.filter((n) => !n.deletedAt && n.kind !== 'phase');
  const graph = buildGraph(active);
  const order = graph.order ?? active.map((n) => n.id);
  const truncated = order.length > maxNodes;
  const kept = new Set(order.slice(0, maxNodes));

  const rank = new Map();
  for (const id of order) {
    if (!kept.has(id)) continue;
    rank.set(
      id,
      Math.max(
        -1,
        ...graph.preds
          .get(id)
          .filter((p) => kept.has(p.id))
          .map((p) => rank.get(p.id)),
      ) + 1,
    );
  }
  const layers = new Map();
  for (const id of rank.keys()) {
    const r = rank.get(id);
    layers.set(r, [...(layers.get(r) ?? []), id]);
  }
  const es = (id) => analysis.items[id]?.es ?? '';
  const positioned = [];
  for (const [r, ids] of [...layers].sort((a, b) => a[0] - b[0])) {
    ids.sort((a, b) => es(a).localeCompare(es(b)) || (graph.byId.get(a).name ?? a).localeCompare(graph.byId.get(b).name ?? b));
    ids.forEach((id, index) =>
      positioned.push({
        id,
        rank: r,
        x: r * (NODE_W + GAP_X),
        y: index * (NODE_H + GAP_Y),
        w: NODE_W,
        h: NODE_H,
        node: graph.byId.get(id),
      }),
    );
  }
  const critical = (id) => Boolean(analysis.items[id]?.critical);
  const edges = [];
  for (const id of rank.keys())
    for (const p of graph.preds.get(id))
      if (kept.has(p.id)) edges.push({ from: p.id, to: id, type: p.type, lag: p.lag, critical: critical(p.id) && critical(id) });

  return {
    nodes: positioned,
    edges,
    width: positioned.length ? Math.max(...positioned.map((n) => n.x + n.w)) : 0,
    height: positioned.length ? Math.max(...positioned.map((n) => n.y + n.h)) : 0,
    truncated,
  };
}
