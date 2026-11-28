/**
 * File d'écritures persistée (IndexedDB) : chaque écriture est enregistrée AVANT d'être tentée,
 * donc rien n'est perdu si l'onglet se ferme ou si le dossier est indisponible.
 * Une entrée par fichier : les écritures successives sont fusionnées en gardant la base d'origine
 * (nécessaire à la fusion à trois voies lors du rejeu).
 */
import { newId } from '../core/ids.js';

export function createWriteQueue({ kv, now = Date.now }) {
  const sorted = (entries) => entries.sort((a, b) => a.enqueuedAt - b.enqueuedAt || a.id.localeCompare(b.id));

  return {
    list: async () => sorted(await kv.values()),
    count: async () => (await kv.keys()).length,
    get: (id) => kv.get(id),

    async enqueue({ domain, base, baseHash, proposed }) {
      const existing = (await kv.values()).find((e) => e.domain === domain);
      if (existing) {
        const { conflict: _dropped, ...rest } = existing;
        const entry = { ...rest, proposed, status: 'pending', attempts: 0, lastError: null };
        await kv.set(entry.id, entry);
        return entry;
      }
      const entry = {
        id: newId('wq', { now: now() }),
        domain,
        base,
        baseHash,
        proposed,
        status: 'pending',
        attempts: 0,
        lastError: null,
        enqueuedAt: now(),
      };
      await kv.set(entry.id, entry);
      return entry;
    },
    async update(id, change) {
      const entry = await kv.get(id);
      if (!entry) return null;
      const next = { ...entry, ...change };
      await kv.set(id, next);
      return next;
    },
    remove: (id) => kv.delete(id),
  };
}
