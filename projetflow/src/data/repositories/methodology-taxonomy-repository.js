/** Dépôts « méthodologie » : taxonomie et règles de recommandation (methodology-taxonomy.json), modèles associés (methodology-templates.json). */
import { createDomainRepository } from './domain-repository.js';

export function createMethodologyTaxonomyRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'methodology-taxonomy',
    collections: ['taxonomy', 'recommendationRules'],
    assertCan,
    readPermission: 'methodology.read',
    writePermission: 'methodology.taxonomy',
    actorId,
    now,
  });
}

export function createMethodologyTemplateRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'methodology-templates',
    collections: ['templates'],
    assertCan,
    readPermission: 'methodology.read',
    writePermission: 'methodology.update',
    actorId,
    now,
  });
}
