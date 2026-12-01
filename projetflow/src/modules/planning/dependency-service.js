/**
 * Dépendances entre tâches et jalons : validation et graphe (fonctions pures, algorithmes itératifs).
 * Un nœud : { id, projectId, name, kind?, deletedAt?, dependencies: [{ taskId, type, lagDays }] }.
 */
export const DEPENDENCY_TYPES = Object.freeze(['FS', 'SS', 'FF', 'SF']);
export const MAX_LAG_DAYS = 365;

/** Graphe des nœuds actifs : prédécesseurs, successeurs et ordre topologique (null s'il existe un cycle). */
export function buildGraph(nodes) {
  const active = nodes.filter((n) => !n.deletedAt);
  const byId = new Map(active.map((n) => [n.id, n]));
  const preds = new Map(active.map((n) => [n.id, []]));
  const succs = new Map(active.map((n) => [n.id, []]));
  for (const node of active) {
    for (const dep of node.dependencies ?? []) {
      if (!byId.has(dep.taskId) || dep.taskId === node.id) continue;
      preds.get(node.id).push({ id: dep.taskId, type: dep.type ?? 'FS', lag: dep.lagDays ?? 0 });
      succs.get(dep.taskId).push({ id: node.id, type: dep.type ?? 'FS', lag: dep.lagDays ?? 0 });
    }
  }
  const remaining = new Map(active.map((n) => [n.id, preds.get(n.id).length]));
  const queue = active.filter((n) => remaining.get(n.id) === 0).map((n) => n.id);
  const order = [];
  for (let head = 0; head < queue.length; head += 1) {
    const id = queue[head];
    order.push(id);
    for (const s of succs.get(id)) {
      remaining.set(s.id, remaining.get(s.id) - 1);
      if (remaining.get(s.id) === 0) queue.push(s.id);
    }
  }
  return { byId, preds, succs, order: order.length === active.length ? order : null, remaining };
}

/** Un cycle (identifiants dans l'ordre prédécesseur → successeur), ou null. */
export function findCycle(nodes) {
  const { order, remaining, preds } = buildGraph(nodes);
  if (order) return null;
  const stuck = new Set([...remaining].filter(([, n]) => n > 0).map(([id]) => id));
  // Chaque nœud bloqué a au moins un prédécesseur bloqué : en remontant les prédécesseurs on finit par boucler.
  let current = stuck.values().next().value;
  const seen = new Map();
  const path = [];
  while (!seen.has(current)) {
    seen.set(current, path.length);
    path.push(current);
    current = preds.get(current).find((p) => stuck.has(p.id)).id;
  }
  return path.slice(seen.get(current)).reverse();
}

/** Ajouter « pred → succ » créerait-il un cycle ? (vrai si succ atteint déjà pred, ou si les deux sont identiques) */
export function wouldCreateCycle(nodes, predecessorId, successorId) {
  if (predecessorId === successorId) return true;
  const { succs } = buildGraph(nodes);
  const seen = new Set([successorId]);
  const stack = [successorId];
  while (stack.length) {
    const id = stack.pop();
    for (const s of succs.get(id) ?? []) {
      if (s.id === predecessorId) return true;
      if (!seen.has(s.id)) {
        seen.add(s.id);
        stack.push(s.id);
      }
    }
  }
  return false;
}

const label = (n) => n.name ?? n.id;

/** @returns {{ valid: boolean, errors: { code: string, nodeId: string, message: string, predecessorId?: string, cycle?: string[] }[] }} */
export function validateDependencies(nodes) {
  const errors = [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const fail = (code, node, message, extra = {}) => errors.push({ code, nodeId: node.id, message, ...extra });

  for (const node of nodes.filter((n) => !n.deletedAt)) {
    const seen = new Set();
    for (const dep of node.dependencies ?? []) {
      const target = byId.get(dep.taskId);
      const at = { predecessorId: dep.taskId };
      if (!DEPENDENCY_TYPES.includes(dep.type))
        fail('type', node, `« ${label(node)} » : type de dépendance invalide (FS, SS, FF ou SF attendu).`, at);
      if (!Number.isInteger(dep.lagDays) || Math.abs(dep.lagDays) > MAX_LAG_DAYS)
        fail('lag', node, `« ${label(node)} » : le décalage doit être un entier de ${-MAX_LAG_DAYS} à ${MAX_LAG_DAYS} jours ouvrés.`, at);
      if (dep.taskId === node.id) fail('self', node, `« ${label(node)} » ne peut pas dépendre d’elle-même.`, at);
      else if (seen.has(dep.taskId)) fail('duplicate', node, `« ${label(node)} » a plusieurs dépendances vers la même tâche.`, at);
      else if (!target) fail('missing', node, `« ${label(node)} » dépend d’une tâche introuvable.`, at);
      else if (target.deletedAt) fail('deleted', node, `« ${label(node)} » dépend de « ${label(target)} », qui est supprimée.`, at);
      else if (target.projectId !== node.projectId)
        fail('cross-project', node, `« ${label(node)} » ne peut pas dépendre d’une tâche d’un autre projet.`, at);
      else if (target.kind === 'phase')
        fail('phase', node, `« ${label(node)} » ne peut pas dépendre de la phase « ${label(target)} » : choisissez une tâche.`, at);
      seen.add(dep.taskId);
    }
  }

  if (!errors.length) {
    const cycle = findCycle(nodes);
    if (cycle) {
      const names = [...cycle, cycle[0]].map((id) => label(byId.get(id)));
      errors.push({ code: 'cycle', nodeId: cycle[0], cycle, message: `Dépendance circulaire : ${names.join(' → ')}.` });
    }
  }
  return { valid: errors.length === 0, errors };
}
