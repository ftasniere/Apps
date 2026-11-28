import { h } from '../../core/dom.js';
import { svg } from '../../core/svg.js';
import { layoutPert, NODE_H, NODE_W } from '../../modules/planning/pert-model.js';

const fr = (iso) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }) : '—';
const clip = (text, max = 26) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * Diagramme PERT simplifié : un nœud par tâche ou jalon (durée, début/fin au plus tôt, début/fin au plus tard, marge),
 * liens fléchés, chemin critique en trait épais. Lecture : de gauche à droite, une colonne par « rang » de dépendance.
 */
export function createPertChart({ tasks, milestones, analysis, maxNodes = 400, onSelect = () => {} }) {
  const nodes = [...tasks, ...milestones.map((m) => ({ ...m, isMilestone: true, durationDays: 0 }))];
  const graph = layoutPert({ nodes, analysis, maxNodes });
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const calc = (id) => analysis.items?.[id];

  const edgeEls = graph.edges.map((e) => {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    const x1 = a.x + NODE_W;
    const y1 = a.y + NODE_H / 2;
    const x2 = b.x;
    const y2 = b.y + NODE_H / 2;
    const mid = (x1 + x2) / 2;
    return svg('path', {
      class: `pert-edge${e.critical ? ' pert-edge--critical' : ''}`,
      d: `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`,
      fill: 'none',
      'marker-end': 'url(#pert-arrow)',
      'data-from': e.from,
      'data-to': e.to,
      'data-type': e.type,
    });
  });

  const nodeEls = graph.nodes.map((n) => {
    const c = calc(n.id) ?? {};
    const name = n.node.name ?? n.id;
    const label = `${n.node.isMilestone ? 'Jalon' : 'Tâche'} « ${name} » : durée ${n.node.durationDays ?? 0} jour(s) ouvré(s), début au plus tôt ${c.es ?? '—'}, fin au plus tôt ${c.ef ?? '—'}, début au plus tard ${c.ls ?? '—'}, fin au plus tard ${c.lf ?? '—'}, marge totale ${c.totalFloat ?? '—'} jour(s)${c.critical ? ', chemin critique' : ''}.`;
    return svg(
      'g',
      {
        class: `pert-node${c.critical ? ' pert-node--critical' : ''}${n.node.isMilestone ? ' pert-node--milestone' : ''}`,
        transform: `translate(${n.x},${n.y})`,
        tabindex: 0,
        role: 'button',
        'aria-label': label,
        'data-id': n.id,
        'data-critical': c.critical ? 'true' : 'false',
        onClick: () => onSelect(n.node),
        onKeydown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(n.node)),
      },
      svg('title', {}, label),
      svg('rect', { width: NODE_W, height: NODE_H, rx: 6 }),
      svg('text', { class: 'pert-title', x: 8, y: 18 }, clip(name)),
      svg('text', { x: 8, y: 38 }, `Durée ${n.node.durationDays ?? 0} j`),
      svg('text', { x: 8, y: 56 }, `Tôt ${fr(c.es)} → ${fr(c.ef)}`),
      svg('text', { x: 8, y: 72 }, `Tard ${fr(c.ls)} → ${fr(c.lf)}`),
      svg('text', { class: 'pert-float', x: NODE_W - 8, y: 38, 'text-anchor': 'end' }, `Marge ${c.totalFloat ?? '—'}`),
      c.critical ? svg('text', { class: 'pert-cp', x: NODE_W - 8, y: 18, 'text-anchor': 'end' }, 'CRITIQUE') : null,
    );
  });

  const canvas = svg(
    'svg',
    { class: 'pert__svg', width: graph.width + 8, height: graph.height + 8, role: 'group', 'aria-label': 'Diagramme PERT' },
    svg(
      'defs',
      {},
      svg(
        'marker',
        { id: 'pert-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto' },
        svg('path', { d: 'M0,0 L8,4 L0,8 z', class: 'pert-arrow' }),
      ),
    ),
    ...edgeEls,
    ...nodeEls,
  );
  return h(
    'div',
    { class: 'pert', role: 'region', 'aria-label': 'Diagramme PERT (défilement horizontal)', tabindex: '0' },
    graph.truncated
      ? h(
          'p',
          { class: 'form-error', role: 'status' },
          `Affichage limité aux ${maxNodes} premiers éléments : filtrez par phase pour voir le reste.`,
        )
      : null,
    graph.nodes.length ? canvas : h('p', { class: 'empty' }, 'Aucune tâche à afficher.'),
  );
}
