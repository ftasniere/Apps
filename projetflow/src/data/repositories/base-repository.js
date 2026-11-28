/**
 * Dépôt générique d'une collection d'entités d'un fichier de données.
 * Seule porte d'accès des modules métier : ils n'appellent jamais file-store ni le dossier directement.
 * Les droits sont vérifiés par `assertCan` AVANT toute lecture/écriture ; suppression logique uniquement.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';

export function createRepository({ domain, collection, prefix, engine, assertCan, permissions, actorId = () => null, now = Date.now }) {
  const stamp = () => new Date(now()).toISOString();
  const rows = (envelope) => envelope[collection] ?? [];

  async function load() {
    assertCan(permissions.read);
    return rows((await engine.read(domain)).envelope);
  }
  const mutate = (change) => engine.update(domain, (draft) => (change(draft[collection] ?? (draft[collection] = [])), draft));
  const locate = (list, id) => {
    const index = list.findIndex((e) => e.id === id);
    if (index < 0) throw new AppError('E_NOT_FOUND', 'Élément introuvable.');
    return index;
  };

  return {
    async list({ includeDeleted = false } = {}) {
      return (await load()).filter((e) => includeDeleted || !e.deletedAt);
    },
    async get(id, { includeDeleted = false } = {}) {
      const found = (await load()).find((e) => e.id === id);
      return found && (includeDeleted || !found.deletedAt) ? found : undefined;
    },
    async create(data) {
      assertCan(permissions.write);
      const entity = { ...data, id: newId(prefix, { now: now() }), createdAt: stamp(), createdBy: actorId() };
      const outcome = await mutate((list) => list.push(entity));
      return { status: outcome.status, entity };
    },
    async update(id, patch) {
      assertCan(permissions.write);
      let entity;
      const outcome = await mutate((list) => {
        const index = locate(list, id);
        entity = list[index] = { ...list[index], ...patch, id, updatedAt: stamp(), updatedBy: actorId() };
      });
      return { status: outcome.status, entity };
    },
    /** Suppression logique : l'historique est conservé. */
    async remove(id, { reason } = {}) {
      assertCan(permissions.write);
      const outcome = await mutate((list) => {
        const index = locate(list, id);
        list[index] = { ...list[index], deletedAt: stamp(), deletedBy: actorId(), ...(reason ? { deletionReason: reason } : {}) };
      });
      return { status: outcome.status };
    },
  };
}
