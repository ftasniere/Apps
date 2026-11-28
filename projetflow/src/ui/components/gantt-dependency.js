import { svg } from '../../core/svg.js';

const GAP = 8;

/**
 * Tracé orthogonal d'un lien entre deux barres. `from`/`to` : { x1, x2, y } (début, fin, ordonnée du centre).
 * FS : fin → début ; SS : début → début ; FF : fin → fin ; SF : début → fin.
 */
export function dependencyPath({ type, from, to, rowHeight = 30 }) {
  const fromStart = type === 'SS' || type === 'SF';
  const toStart = type === 'FS' || type === 'SS';
  const sx = fromStart ? from.x1 : from.x2;
  const tx = toStart ? to.x1 : to.x2;
  const out = fromStart ? -GAP : GAP; // sortie de la barre source
  const approach = toStart ? tx - GAP : tx + GAP; // point d'arrivée avant d'entrer dans la barre cible
  const x1 = sx + out;
  const direct = out > 0 ? approach >= x1 : approach <= x1;
  if (direct && type !== 'FF' && type !== 'SF') {
    const mid = (x1 + approach) / 2;
    return `M${sx},${from.y} H${mid} V${to.y} H${tx}`;
  }
  // Cas contournant : on passe par l'interligne entre les deux rangées.
  const lane = to.y + (to.y >= from.y ? -rowHeight / 2 : rowHeight / 2);
  return `M${sx},${from.y} H${x1} V${lane} H${approach} V${to.y} H${tx}`;
}

export function dependencyLine({ dep, path, critical }) {
  return svg('path', {
    class: `gantt-dep${critical ? ' gantt-dep--critical' : ''}`,
    d: path,
    fill: 'none',
    'marker-end': 'url(#gantt-arrow)',
    'data-from': dep.from,
    'data-to': dep.to,
    'data-type': dep.type,
  });
}
