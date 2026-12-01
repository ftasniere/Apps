/**
 * Registre des fichiers JSON de données (un par domaine fonctionnel).
 * PROVISOIRE : la liste des collections sera affinée avec le modèle de données (schémas JSON).
 */
/** settings.json (schéma v2) : configuration, versions de configuration, approbations et notifications internes. */
export const SETTINGS_COLLECTIONS = Object.freeze([
  'customFields',
  'workflows',
  'holidays',
  'projectTemplates',
  'governance',
  'orgSettings',
  'modules',
  'thresholds',
  'valueLists',
  'lifecycles',
  'notificationRules',
  'settingsVersions',
  'approvals',
  'notifications',
]);

/** portfolio.json (schéma v2) : portefeuilles, programmes, initiatives, référentiels, rattachements, vues enregistrées, situations figées. */
export const PORTFOLIO_COLLECTIONS = Object.freeze([
  'programs',
  'directions',
  'strategicObjectives',
  'portfolioEntries',
  'portfolios',
  'initiatives',
  'scoring',
  'savedViews',
  'snapshots',
]);

const define = (file, collections) => Object.freeze({ file, collections: Object.freeze(collections) });

export const DATA_FILES = Object.freeze({
  'app-settings': define('app-settings.json', []),
  users: define('users.json', ['users']),
  roles: define('roles.json', ['roles']),
  projects: define('projects.json', ['projects']),
  tasks: define('tasks.json', ['tasks', 'milestones', 'baselines']),
  risks: define('risks.json', ['risks']),
  resources: define('resources.json', ['resources', 'skills', 'assignments']),
  documents: define('documents.json', ['documents', 'templates', 'documentSettings']),
  communication: define('communication.json', ['communications', 'messageTemplates', 'communicationSettings']),
  stakeholders: define('stakeholders.json', ['stakeholders']),
  meetings: define('meetings.json', ['meetings']),
  'communication-plan': define('communication-plan.json', ['plans']),
  // comm-notifications.json : règles de déclenchement et historique (distinct de settings.json › notifications, notifications internes).
  notifications: define('comm-notifications.json', ['notificationConfigs', 'notificationLog']),
  'project-weather': define('project-weather.json', ['weathers', 'weatherSettings']),
  'presentation-templates': define('presentation-templates.json', ['templates']),
  'presentation-generation': define('presentation-generation.json', ['generations']),
  methodology: define('methodology.json', ['cards', 'settings']),
  'methodology-taxonomy': define('methodology-taxonomy.json', ['taxonomy', 'recommendationRules']),
  'methodology-templates': define('methodology-templates.json', ['templates']),
  decisions: define('decisions.json', ['decisions', 'changeRequests', 'meetings', 'alertAcks']),
  portfolio: define('portfolio.json', PORTFOLIO_COLLECTIONS),
  settings: define('settings.json', SETTINGS_COLLECTIONS),
  audit: define('audit.json', ['entries']),
});

export const DOMAINS = Object.freeze(Object.keys(DATA_FILES));
export const SCHEMA_VERSION = 1;
/** Version de schéma cible par fichier (1 par défaut) ; toute évolution exige une migration dans `data/migrations`. */
export const SCHEMA_VERSIONS = Object.freeze({ settings: 2, portfolio: 2, decisions: 2, documents: 2, resources: 2 });
export const schemaVersionOf = (domain) => SCHEMA_VERSIONS[domain] ?? SCHEMA_VERSION;

export const fileNameOf = (domain) => {
  if (!Object.hasOwn(DATA_FILES, domain)) throw new Error(`Domaine inconnu : ${domain}`);
  return DATA_FILES[domain].file;
};
