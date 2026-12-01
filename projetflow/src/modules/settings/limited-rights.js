/**
 * Droits limités du Gestionnaire sur le paramétrage (modèles, listes de valeurs) : fermés par défaut, ouverts par
 * l'Administrateur (réglage « managerRights »). L'Administrateur a toujours le droit ; l'Utilisateur jamais.
 * Retourne le droit de la matrice à exiger pour l'écriture.
 */
import { AppError } from '../../core/errors.js';
import { ORG_ID, resolveOrg } from './config.js';

export async function limitedPermission({ repo, auth }, kind) {
  if (auth.can('settings.global.update')) return 'settings.global.update';
  auth.assertCan('settings.limited');
  const { orgSettings } = await repo.snapshot();
  if (!resolveOrg(orgSettings.find((o) => o.id === ORG_ID)).managerRights[kind])
    throw new AppError('E_FORBIDDEN', 'Ce droit n’a pas été accordé aux Gestionnaires par l’Administrateur.');
  return 'settings.limited';
}
