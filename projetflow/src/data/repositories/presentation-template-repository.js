/** Dépôts « présentations » : modèles (presentation-templates.json) et journal des générations (presentation-generation.json). */
import { createDomainRepository } from './domain-repository.js';

export function createPresentationTemplateRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'presentation-templates',
    collections: ['templates'],
    assertCan,
    readPermission: 'weather.read',
    writePermission: 'weather.templates',
    actorId,
    now,
  });
}

export function createPresentationGenerationRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'presentation-generation',
    collections: ['generations'],
    assertCan,
    readPermission: 'weather.read',
    writePermission: 'weather.generate',
    actorId,
    now,
  });
}
