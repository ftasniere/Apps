/**
 * resources.json v1 → v2 : ajoute la propriété FACULTATIVE `accountLogin` (identifiant de connexion lié à la personne, pour les
 * notifications et la liste « mes revues » du module documents). Aucune donnée n'est modifiée ; pure, idempotente.
 */
export const migrateResourcesV1ToV2 = (envelope) => structuredClone(envelope);
