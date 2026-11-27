/** Profils applicatifs (configuration, pas de donnée métier). */
export const PROFILES = Object.freeze([
  { id: 'user', label: 'Utilisateur', requiresAuth: false },
  { id: 'manager', label: 'Gestionnaire', requiresAuth: true },
  { id: 'admin', label: 'Administrateur', requiresAuth: true },
]);

export const DEFAULT_PROFILE = 'user';

export const profileLabel = (id) => PROFILES.find((p) => p.id === id)?.label ?? id;
