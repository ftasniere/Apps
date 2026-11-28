import { SETTINGS_COLLECTIONS } from '../files.js';

/**
 * settings.json v1 → v2 : ajoute les collections de paramétrage et rattache les champs personnalisés existants
 * (qui ne concernaient que les projets) à l'entité « project ». Aucune donnée existante n'est retirée ni modifiée.
 */
export function migrateSettingsV1ToV2(envelope) {
  const next = structuredClone(envelope);
  for (const name of SETTINGS_COLLECTIONS) if (!(name in next)) next[name] = [];
  if (Array.isArray(next.customFields))
    next.customFields = next.customFields.map((field) => (field?.entity ? field : { ...field, entity: 'project' }));
  return next;
}
