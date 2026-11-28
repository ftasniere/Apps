/**
 * Registre des fichiers JSON de données (un par domaine fonctionnel).
 * PROVISOIRE : la liste des collections sera affinée avec le modèle de données (schémas JSON).
 */
const define = (file, collections) => Object.freeze({ file, collections: Object.freeze(collections) });

export const DATA_FILES = Object.freeze({
  'app-settings': define('app-settings.json', []),
  users: define('users.json', ['users']),
  roles: define('roles.json', ['roles']),
  projects: define('projects.json', ['projects']),
  tasks: define('tasks.json', ['tasks', 'milestones', 'baselines']),
  risks: define('risks.json', ['risks']),
  resources: define('resources.json', ['resources', 'skills', 'assignments']),
  documents: define('documents.json', ['documents']),
  decisions: define('decisions.json', ['decisions', 'changeRequests', 'meetings', 'alertAcks']),
  portfolio: define('portfolio.json', ['programs', 'directions', 'strategicObjectives', 'portfolioEntries']),
  settings: define('settings.json', ['customFields', 'workflows', 'holidays', 'projectTemplates', 'governance']),
  audit: define('audit.json', ['entries']),
});

export const DOMAINS = Object.freeze(Object.keys(DATA_FILES));
export const SCHEMA_VERSION = 1;

export const fileNameOf = (domain) => {
  if (!Object.hasOwn(DATA_FILES, domain)) throw new Error(`Domaine inconnu : ${domain}`);
  return DATA_FILES[domain].file;
};
