import { DATA_FILES } from '../files.js';

/**
 * decisions.json v1 → v2 : ajoute `meetings` (comités de pilotage) et `alertAcks` (acquittements d'alertes), introduits par le
 * module gouvernance sans changement de version. Aucune donnée existante n'est retirée ni modifiée ; idempotente.
 */
export function migrateDecisionsV1ToV2(envelope) {
  const next = structuredClone(envelope);
  for (const name of DATA_FILES.decisions.collections) if (!(name in next)) next[name] = [];
  return next;
}
