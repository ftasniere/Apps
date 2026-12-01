/** Profils/rôles applicatifs. Un compte a un seul rôle ; « user » n'a pas de compte. */
const define = (id, label, requiresAuth, rank) => Object.freeze({ id, label, requiresAuth, rank });

export const ROLES = Object.freeze({
  user: define('user', 'Utilisateur', false, 0),
  manager: define('manager', 'Gestionnaire', true, 1),
  admin: define('admin', 'Administrateur', true, 2),
});

export const PROFILES = Object.freeze(Object.values(ROLES));
export const DEFAULT_ROLE = 'user';
/** Rôles pouvant porter un compte (identifiant + mot de passe). */
export const ACCOUNT_ROLES = Object.freeze(PROFILES.filter((r) => r.requiresAuth).map((r) => r.id));

export const isRole = (id) => Object.hasOwn(ROLES, id);
export const requiresAuth = (id) => (isRole(id) ? ROLES[id].requiresAuth : true);
export const profileLabel = (id) => (isRole(id) ? ROLES[id].label : String(id));
