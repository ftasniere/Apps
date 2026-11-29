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
  'projects.archive': row(false, true, true),
  'projects.delete': row(false, false, true),
  'projects.export': row(true, true, true),
  'tasks.manage': row(false, true, true),
  'decisions.manage': row(false, true, true),
  'decisions.decide': row(false, true, true),
  'alerts.acknowledge': row(false, true, true),
  // Droits limités du Gestionnaire (modèles, listes de valeurs) : effectifs seulement si l'Administrateur les ouvre (réglage « managerRights »).
  'portfolio.manage': row(false, true, true),
  'settings.limited': row(false, true, true),
  // Documentation projet (métadonnées et références : les fichiers restent dans OneDrive, SharePoint ou Teams).
  'documents.read': row(true, true, true),
  'documents.create': row(false, true, true),
  'documents.update': row(false, true, true),
  'documents.comment': row(false, true, true),
  'documents.review': row(false, true, true),
  'documents.validate': row(false, true, true),
  'documents.publish': row(false, true, true),
  'documents.delete': row(false, false, true),
  'documents.templates': row(false, true, true),
  'documents.confidentiality': row(false, true, true),
  // Communication projet : lecture pour tous ; pilotage pour Gestionnaire et Administrateur ; réglages globaux pour l'Administrateur.
  'communication.read': row(true, true, true),
  'communication.create': row(false, true, true),
  'communication.update': row(false, true, true),
  'communication.validate': row(false, true, true),
  'communication.send': row(false, true, true),
  'communication.stakeholders': row(false, true, true),
  'communication.meetings': row(false, true, true),
  'communication.templates': row(false, true, true),
  'communication.notifications': row(false, false, true),
  'communication.settings': row(false, false, true),
  // Météo projet et présentations : lecture pour tous ; pilotage pour Gestionnaire et Administrateur ; suppression de modèle et règles pour l'Administrateur.
  'weather.read': row(true, true, true),
  'weather.create': row(false, true, true),
  'weather.update': row(false, true, true),
  'weather.validate': row(false, true, true),
  'weather.generate': row(false, true, true),
  'weather.templates': row(false, true, true),
  'weather.templates.delete': row(false, false, true),
  'weather.settings': row(false, false, true),
  // Boîte à outils méthodologique : lecture des fiches publiées pour tous ; pilotage éditorial pour Gestionnaire et Administrateur.
  'methodology.read': row(true, true, true),
  'methodology.create': row(false, true, true),
  'methodology.update': row(false, true, true),
  'methodology.review': row(false, true, true),
  'methodology.validate': row(false, true, true),
  'methodology.publish': row(false, true, true),
  'methodology.use': row(false, true, true),
  'methodology.export': row(false, true, true),
  'methodology.delete': row(false, false, true),
  'methodology.taxonomy': row(false, false, true),
  'methodology.rules': row(false, false, true),
  'methodology.settings': row(false, false, true),
  'methodology.import': row(false, false, true),
});

/**
 * @param {string} role
 * @param {string} permission
 * @param {{ visibility?: string }} [resource] ressource concernée (autorisation par projet)
 */
export function can(role, permission, resource) {
  if (!(Object.hasOwn(PERMISSIONS, permission) && PERMISSIONS[permission][role] === true)) return false;
  // Autorisation par projet : un projet réservé aux gestionnaires est invisible pour le profil Utilisateur.
  if (resource?.visibility === 'managers' && permission.startsWith('projects.') && role === 'user') return false;
  return true;
}

export function assertCan(role, permission, resource) {
  if (!can(role, permission, resource)) throw new AppError('E_FORBIDDEN', 'Action non autorisée pour votre profil.');
}
