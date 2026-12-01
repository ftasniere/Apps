/**
 * Fusion à trois voies (base / ma version / version distante) d'enveloppes JSON.
 * - Collections d'objets à `id` : fusion par entité puis par champ.
 * - Autres valeurs : comparées en bloc.
 * - Un chemin en conflit n'est JAMAIS tranché automatiquement : il est listé (`path`, `mine`, `theirs`, `base`)
 *   et ne se résout que par un choix explicite (`choices[path]` ou `choices['*']` : 'mine' | 'theirs').
 */
import { META_KEYS, canonicalize } from '../data/envelope.js';

const same = (a, b) => canonicalize(a) === canonicalize(b);
const isEntity = (x) => x && typeof x === 'object' && !Array.isArray(x) && typeof x.id === 'string';
const isEntityList = (v) => Array.isArray(v) && v.every(isEntity);

/**
 * @returns {{ merged: object|null, conflicts: { path: string, kind: string, base: unknown, mine: unknown, theirs: unknown }[] }}
 *   `merged` est null tant qu'il reste des conflits non résolus.
 */
export function mergeEnvelopes(base, mine, theirs, { choices = {} } = {}) {
  const conflicts = [];
  const b0 = base ?? {};
  const pick = (path) => choices[path] ?? choices['*'];

  if (mine.schemaVersion !== theirs.schemaVersion) {
    conflicts.push({
      path: 'schemaVersion',
      kind: 'value',
      base: b0.schemaVersion,
      mine: mine.schemaVersion,
      theirs: theirs.schemaVersion,
    });
    return { merged: null, conflicts };
  }

  function mergeValue(path, b, m, t) {
    if (same(m, t)) return m;
    if (same(b, m)) return t;
    if (same(b, t)) return m;
    const choice = pick(path);
    if (choice === 'mine') return m;
    if (choice === 'theirs') return t;
    conflicts.push({ path, kind: 'value', base: b, mine: m, theirs: t });
    return undefined;
  }

  function mergeEntity(key, id, b, m, t) {
    const path = `${key}/${id}`;
    if (same(m, t)) return m;
    if (same(b, m)) return t;
    if (same(b, t)) return m;
    if (m === undefined || t === undefined) {
      const choice = pick(path);
      if (choice === 'mine') return m;
      if (choice === 'theirs') return t;
      conflicts.push({ path, kind: 'delete-modify', base: b, mine: m, theirs: t });
      return undefined;
    }
    const out = {};
    const fields = new Set([...Object.keys(m), ...Object.keys(t), ...Object.keys(b ?? {})]);
    for (const field of fields) {
      const value = mergeValue(`${path}/${field}`, b?.[field], m[field], t[field]);
      if (value !== undefined) out[field] = value;
    }
    return out;
  }

  function mergeList(key, b = [], m = [], t = []) {
    const byId = (list) => new Map(list.map((e) => [e.id, e]));
    const [bm, mm, tm] = [byId(b), byId(m), byId(t)];
    const order = [...new Set([...tm.keys(), ...mm.keys(), ...bm.keys()])];
    return order.map((id) => mergeEntity(key, id, bm.get(id), mm.get(id), tm.get(id))).filter((e) => e !== undefined);
  }

  const merged = {};
  const keys = new Set([...Object.keys(mine), ...Object.keys(theirs), ...Object.keys(b0)].filter((k) => !META_KEYS.includes(k)));
  for (const key of keys) {
    const parts = [b0[key], mine[key], theirs[key]].filter((v) => v !== undefined && v !== null);
    const value =
      parts.length && parts.every(isEntityList)
        ? mergeList(key, b0[key] ?? [], mine[key] ?? [], theirs[key] ?? [])
        : mergeValue(key, b0[key], mine[key], theirs[key]);
    if (value !== undefined) merged[key] = value;
  }
  // Métadonnées : celles de la version distante ; l'appelant re-scelle (révision, auteur, empreinte).
  for (const key of META_KEYS) if (theirs[key] !== undefined) merged[key] = theirs[key];

  return conflicts.length ? { merged: null, conflicts } : { merged, conflicts: [] };
}
