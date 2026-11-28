/** Réglages du planning dans settings.json : workflow des statuts de tâche et jours fériés (écriture réservée à l'Administrateur). */
import { createRepository } from './base-repository.js';

const common = { domain: 'settings', permissions: { read: 'projects.read', write: 'settings.global.update' } };

export const createWorkflowRepository = ({ engine, assertCan, actorId, now }) =>
  createRepository({ ...common, collection: 'workflows', prefix: 'wfl', engine, assertCan, actorId, now });
export const createHolidayRepository = ({ engine, assertCan, actorId, now }) =>
  createRepository({ ...common, collection: 'holidays', prefix: 'hol', engine, assertCan, actorId, now });
