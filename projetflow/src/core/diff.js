/** Différence entre deux versions d'un objet : seuls les champs modifiés (métadonnées de mise à jour ignorées). */
const META = new Set(['updatedAt', 'updatedBy']);
const canon = (value) =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v,
  );

export function diffObjects(previous, next) {
  const oldValue = {};
  const newValue = {};
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (META.has(key) || canon(previous[key]) === canon(next[key])) continue;
    if (previous[key] !== undefined) oldValue[key] = previous[key];
    if (next[key] !== undefined) newValue[key] = next[key];
  }
  return { oldValue, newValue };
}
