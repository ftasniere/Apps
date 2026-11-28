/**
 * Dépôt générique d'une collection d'entités d'un fichier de données.
 * Seule porte d'accès des modules métier : ils n'appellent jamais file-store ni le dossier directement.
 * Les droits sont vérifiés par `assertCan` AVANT toute lecture/écriture ; suppression logique uniquement.
 * `hooks.beforeCreate(list, entity)` / `hooks.beforeUpdate(list, previous, next)` s'exécutent sur la version la
 * plus récente des données, avant l'écriture : ils peuvent lever une erreur pour la refuser (ex. code déjà utilisé).
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';

export function createRepository({
  domain,
  collection,
  prefix,
  engine,
  assertCan,
  permissions,
  hooks = {},
  actorId = () => null,
  now = Date.now,
}) {
  // Droits : `create`, `update`, `remove` retombent sur `write` ; chaque appel peut imposer une permission.
  const need = (kind, override) => override ?? permissions[kind] ?? permissions.write;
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
    async create(data, { permission } = {}) {
      assertCan(need('create', permission));
      const entity = { ...data, id: newId(prefix, { now: now() }), createdAt: stamp(), createdBy: actorId() };
      const outcome = await mutate((list) => {
        hooks.beforeCreate?.(list, entity);
        list.push(entity);
      });
      return { status: outcome.status, entity };
    },
    /** `patch` : objet fusionné, ou fonction (ancienne version) → objet. Retourne aussi `previous`. */
    async update(id, patch, { permission } = {}) {
      assertCan(need('update', permission));
      let entity;
      let previous;
      const outcome = await mutate((list) => {
        const index = locate(list, id);
        previous = list[index];
        const changes = typeof patch === 'function' ? patch(previous) : patch;
        entity = { ...previous, ...changes, id, updatedAt: stamp(), updatedBy: actorId() };
        for (const key of Object.keys(entity)) if (entity[key] === undefined) delete entity[key]; // champ vidé : retiré
        hooks.beforeUpdate?.(list, previous, entity);
        list[index] = entity;
      });
      return { status: outcome.status, entity, previous };
    },
    /** Suppression logique : l'historique est conservé. */
    async remove(id, { reason, permission } = {}) {
      assertCan(need('remove', permission));
      let entity;
      const outcome = await mutate((list) => {
        const index = locate(list, id);
        entity = list[index] = { ...list[index], deletedAt: stamp(), deletedBy: actorId(), ...(reason ? { deletionReason: reason } : {}) };
      });
      return { status: outcome.status, entity };
    },
  };
}
