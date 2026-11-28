/**
 * Champs personnalisés et listes de valeurs. Toute modification de configuration conserve d'abord une version de
 * l'ENSEMBLE de la configuration : ces dépôts partagent donc la portée transactionnelle de `settings-repository`.
 */
export { createSettingsRepository as createCustomFieldsRepository } from './settings-repository.js';
