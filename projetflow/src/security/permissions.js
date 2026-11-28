/**
 * Matrice de permissions (module.action × rôle), définie en code et figée :
 * un fichier modifiable sur OneDrive ne doit jamais pouvoir élever des droits.
 * Refus par défaut : rôle ou permission inconnus ⇒ false.
 * Tout nouveau module doit déclarer ses permissions ici (explicitement pour chaque rôle).
 */
import { AppError } from '../core/errors.js';

const row = (user, manager, admin) => Object.freeze({ user, manager, admin });

export const PERMISSIONS = Object.freeze({
  'projects.read': row(true, true, true),
  'projects.create': row(false, true, true),
  'projects.update': row(false, true, true),
  'risks.manage': row(false, true, true),
  'resources.manage': row(false, true, true),
  'users.manage': row(false, false, true),
  'onedrive.select-folder': row(false, false, true),
  'settings.global.update': row(false, false, true),
  'audit.read': row(false, true, true),
  'account.change-own-password': row(false, true, true),
});

/**
 * @param {string} role
 * @param {string} permission
 * @param {unknown} [_resource] point d'extension : autorisation par ressource (ex. projet autorisé)
 */
export function can(role, permission, _resource) {
  return Object.hasOwn(PERMISSIONS, permission) && PERMISSIONS[permission][role] === true;
}

export function assertCan(role, permission, resource) {
  if (!can(role, permission, resource)) throw new AppError('E_FORBIDDEN', 'Action non autorisée pour votre profil.');
}
