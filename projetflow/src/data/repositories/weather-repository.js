/** Dépôt « météo projet » (project-weather.json : météos et réglages). Écritures via le moteur de synchronisation. */
import { createDomainRepository } from './domain-repository.js';

export function createWeatherRepository({ engine, assertCan, actorId, now }) {
  return createDomainRepository({
    engine,
    domain: 'project-weather',
    collections: ['weathers', 'weatherSettings'],
    assertCan,
    readPermission: 'weather.read',
    writePermission: 'weather.update',
    actorId,
    now,
  });
}
