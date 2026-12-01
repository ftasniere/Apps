/** Dépôt des projets (projects.json). Étend le dépôt générique : droits propres à chaque opération et unicité du code. */
import { AppError } from '../../core/errors.js';
import { createRepository } from './base-repository.js';
import { normalizeText } from '../../core/text.js';

const duplicate = (list, entity) =>
  list.some((p) => p.id !== entity.id && !p.deletedAt && normalizeText(p.code) === normalizeText(entity.code));
const refuse = () => new AppError('E_DUPLICATE_CODE', 'Ce code est déjà utilisé par un autre projet.');

export function createProjectRepository({ engine, assertCan, actorId, now }) {
  return createRepository({
    domain: 'projects',
    collection: 'projects',
    prefix: 'prj',
    engine,
    assertCan,
    actorId,
    now,
    permissions: { read: 'projects.read', create: 'projects.create', update: 'projects.update', remove: 'projects.delete' },
    // Contrôlé sur la version la plus récente du fichier, juste avant l'écriture.
    hooks: {
      beforeCreate: (list, entity) => {
        if (duplicate(list, entity)) throw refuse();
      },
      beforeUpdate: (list, _previous, entity) => {
        if (duplicate(list, entity)) throw refuse();
      },
    },
  });
}
