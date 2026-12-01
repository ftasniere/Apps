import { createStore } from './core/store.js';
import { createRouter } from './core/router.js';
import { createNotifier } from './core/notifications.js';
import { installGlobalErrorHandlers, toUserMessage } from './core/errors.js';
import { openLocalDb, localStores } from './core/idb.js';
import { DEFAULT_ROLE } from './security/roles.js';
import { PBKDF2_ITERATIONS } from './security/crypto.js';
import { createAuditLog, createForwardingAuditSink, createOutboxAuditSink } from './security/audit.js';
import { createLockout } from './security/lockout.js';
import { createSessionManager } from './security/session.js';
import { createSessionSettings } from './security/session-settings.js';
import { createIdbAccountStore } from './security/account-store.js';
import { createAccountService } from './security/accounts.js';
import { createAuthService } from './security/auth.js';
import { appShell } from './ui/layouts/app-shell.js';
import { profileButton } from './ui/components/profile-button.js';
import { openLoginModal } from './ui/components/login-modal.js';
import { openBootstrapModal, openChangePasswordModal } from './ui/components/account-modals.js';
import { homeView } from './ui/pages/home.js';
import { notFoundView } from './ui/pages/not-found.js';
import { createUsersView } from './ui/pages/users.js';
import { createDataLocationView } from './ui/pages/data-location.js';
import { createOneDrive } from './onedrive/index.js';
import { createPlanning } from './composition/planning.js';
import { createGovernance } from './composition/governance.js';
import { createDocuments } from './composition/documents.js';
import { createDocumentPrefs } from './modules/documents/document-prefs.js';
import { createDocumentsPage } from './ui/pages/documents.js';
import { createDocumentDetailPage } from './ui/pages/document-detail.js';
import { createDocumentFormPage } from './ui/pages/document-form.js';
import { createLinkedDocumentsPage } from './ui/pages/documents-linked.js';
import { createDocumentTemplatesPage } from './ui/pages/document-templates.js';
import { createDocumentDiffusionPage } from './ui/pages/document-diffusion.js';
import { createDocumentSettingsView } from './ui/pages/document-settings.js';
import { documentProjectTab } from './ui/components/document-project-tab.js';
import { createCommunication } from './composition/communication.js';
import { createWeather } from './composition/weather.js';
import { createMethodology } from './composition/methodology.js';
import { createIntegration } from './composition/integration.js';
import { portfolioOverviewPanel, projectOverviewPanel } from './ui/components/dashboard-sections.js';
import { contextualActions } from './ui/components/contextual-actions.js';
import { watchFocus } from './ui/components/focus-highlight.js';
import { globalSearch } from './ui/components/global-search.js';
import { notificationBell } from './ui/components/notification-bell.js';
import { breadcrumb } from './ui/components/breadcrumb.js';
import { createSearchResultsPage } from './ui/pages/search-results.js';
import { createUnifiedNotificationsPage } from './ui/pages/unified-notifications.js';
import { createMethodologyPrefs } from './modules/methodology/methodology-prefs.js';
import { methodologyProjectTab } from './ui/components/methodology-project-tab.js';
import { createMethodologyLibraryPage } from './ui/pages/methodology-library.js';
import { createMethodologyDetailPage } from './ui/pages/methodology-detail.js';
import { createMethodologyFormPage } from './ui/pages/methodology-form.js';
import { createMethodologyRecommendationsPage } from './ui/pages/methodology-recommendations.js';
import { createMethodologyDashboardPage } from './ui/pages/methodology-dashboard.js';
import { createMethodologySettingsPage } from './ui/pages/methodology-settings.js';
import { createMethodologyTemplatesPage } from './ui/pages/methodology-templates.js';
import { weatherProjectTab } from './ui/components/weather-project-tab.js';
import { createProjectWeatherPage, createWeatherEditPage } from './ui/pages/project-weather.js';
import { createWeatherHistoryPage } from './ui/pages/weather-history.js';
import { createWeatherPresentationPage } from './ui/pages/weather-presentation.js';
import { createPresentationTemplatesPage, createPresentationTemplateEditPage } from './ui/pages/presentation-templates.js';
import { createWeatherSettingsPage } from './ui/pages/weather-settings.js';
import { createCommunicationPrefs } from './modules/communication/communication-prefs.js';
import { communicationProjectTab } from './ui/components/communication-project-tab.js';
import {
  createCommunicationDashboardPage,
  createCommunicationListPage,
  createCommunicationDetailPage,
  createCommunicationFormPage,
  createDeliveryHistoryPage,
} from './ui/pages/communication.js';
import { createStakeholdersPage, createStakeholderMatrixPage } from './ui/pages/stakeholders.js';
import { createCommunicationPlanPage } from './ui/pages/communication-plan.js';
import { createMeetingsPage, createMeetingDetailPage } from './ui/pages/meetings.js';
import { createCommunicationNotificationsPage } from './ui/pages/communication-notifications.js';
import { createGovernanceShell } from './ui/pages/governance-shell.js';
import { createRisksView, createMatrixView, createActionsView } from './ui/pages/risks.js';
import { createDecisionsView } from './ui/pages/decisions.js';
import { createChangeRequestsView } from './ui/pages/change-requests.js';
import { createSteeringCommitteeView } from './ui/pages/steering-committee.js';
import { createGovernanceAuditView } from './ui/pages/governance-audit.js';
import { createAlertsPage } from './ui/pages/alerts.js';
import { createGovernanceSettingsView } from './ui/pages/governance-settings.js';
import { createPlanningPage } from './ui/pages/planning.js';
import { createPlanningSettingsView } from './ui/pages/planning-settings.js';
import { createProjects, forwardToSharedAudit } from './composition/projects.js';
import { createProjectListPage } from './ui/pages/project-list.js';
import { createProjectDetailPage } from './ui/pages/project-detail.js';
import { createProjectFormPage } from './ui/pages/project-form.js';
import { createProjectDashboardPage } from './ui/pages/project-dashboard.js';
import { createSettings } from './composition/settings.js';
import { createPortfolio } from './composition/portfolio.js';
import { createPortfolioDashboardPage, createPrioritizationPage, createMappingPage } from './ui/pages/portfolio-dashboard.js';
import { createPortfolioListPage } from './ui/pages/portfolio-list.js';
import { createPortfolioDetailPage } from './ui/pages/portfolio-detail.js';
import { createReportsPage, createExportCenterPage } from './ui/pages/reports.js';
import { createCustomFieldsPage, createValueListsPage } from './ui/pages/custom-fields.js';
import { createWorkflowsPage } from './ui/pages/workflows.js';
import { createTemplatesPage } from './ui/pages/templates.js';
import { createSettingsPage } from './ui/pages/settings.js';
import { DEFAULT_ORG, isModuleEnabled } from './modules/settings/config.js';
import { setDisplayFormat } from './ui/pages/page-helpers.js';
import { downloadText } from './core/download.js';
import { h } from './core/dom.js';
import { openConnectModal } from './ui/components/onedrive-connect-modal.js';
import { openConflictModal } from './ui/components/conflict-modal.js';
import { syncStatus, openSyncDetails } from './ui/components/sync-status.js';

const ACTIVITY_EVENTS = ['click', 'keydown'];
const EXPIRY_CHECK_MS = 15_000;

/** Assemble l'application (composition root). Aucune logique métier ici. */
export function createApp({
  root,
  win = window,
  idb = win.indexedDB ?? globalThis.indexedDB,
  iterations = PBKDF2_ITERATIONS,
  now = Date.now,
  accountStore,
  onedrive: onedriveOptions = {},
  download = (file) => downloadText(win, file),
  ui: uiOptions = {},
}) {
  const store = createStore({ profile: DEFAULT_ROLE, user: null, mustChangePassword: false });
  const notifier = createNotifier();

  // Stockage local : si IndexedDB est indisponible, repli sur la mémoire (session non conservée).
  const db = openLocalDb(idb).catch((error) => {
    console.warn(error);
    notifier.notify({ level: 'warning', message: 'Stockage local indisponible : votre session ne sera pas conservée.' });
    return null;
  });
  const kvs = localStores(db);

  // Journal : file locale, et recopie des événements projets/ressources/champs vers audit.json (OneDrive) une fois le module prêt.
  let sharedAuditSink = { append: async () => {} };
  const audit = createAuditLog({
    sink: createForwardingAuditSink({
      local: createOutboxAuditSink(kvs.auditOutbox),
      remote: { append: (entry) => sharedAuditSink.append(entry) },
      shouldForward: forwardToSharedAudit,
    }),
    now,
  });
  const lockout = createLockout({ kv: kvs.lockouts, now });
  const accounts_ = accountStore ?? createIdbAccountStore(kvs.accounts); // PROVISOIRE : voir security/account-store.js
  const accounts = createAccountService({ store: accounts_, audit, lockout, now, iterations });
  const session = createSessionManager({ kv: kvs.session, prefs: kvs.preferences, now });
  const auth = createAuthService({ accountStore: accounts_, accounts, session, lockout, audit, now, iterations });

  const safeSessionStorage = () => {
    try {
      return win.sessionStorage;
    } catch {
      return null;
    }
  };
  const onedrive = createOneDrive({
    kvs,
    audit,
    now,
    authorize: (permission) => auth.assertCan(permission),
    actorId: () => auth.state().user?.id ?? null,
    fsApi: onedriveOptions.fsApi ?? win,
    reviveHandle: onedriveOptions.reviveHandle,
    sleep: onedriveOptions.sleep,
    sessionStorage: onedriveOptions.sessionStorage ?? safeSessionStorage(),
    pollMs: onedriveOptions.pollMs,
    retryDelaysMs: onedriveOptions.retryDelaysMs,
    win,
  });

  const projects = createProjects({ engine: onedrive.engine, auth, audit, now });
  sharedAuditSink = projects.sharedAuditSink;
  // Le planning et la gouvernance lisent la configuration (jours ouvrés, seuils d'alerte) : liaison tardive.
  const config = {};
  const planning = createPlanning({
    engine: onedrive.engine,
    auth,
    audit,
    projectService: projects.service,
    customFields: projects.customFields,
    getWeekdays: async () => (await config.settings.getOrg()).weekdays,
    now,
  });
  const governance = createGovernance({
    engine: onedrive.engine,
    auth,
    audit,
    projectService: projects.service,
    customFields: projects.customFields,
    auditRepo: projects.repos.audit,
    getThresholds: () => config.settings.getThresholds(),
    now,
  });
  const documentsModule = createDocuments({
    engine: onedrive.engine,
    auth,
    audit,
    projectService: projects.service,
    customFields: projects.customFields,
    notifications: projects.notifications,
    planning,
    governance,
    attachments: { write: (dirs, name, data) => onedrive.fileStore.writeAttachment(dirs, name, data) },
    organization: () => config.settings.getOrg(),
    now,
  });
  const documentPrefs = createDocumentPrefs({ kv: kvs.preferences, auth });
  const communicationModule = createCommunication({
    engine: onedrive.engine,
    auth,
    audit,
    projectService: projects.service,
    customFields: projects.customFields,
    notifications: projects.notifications,
    planning,
    governance,
    documents: documentsModule,
    organization: () => config.settings.getOrg(),
    now,
  });
  const communicationPrefs = createCommunicationPrefs({ kv: kvs.preferences, auth });
  const weatherModule = createWeather({
    engine: onedrive.engine,
    auth,
    audit,
    projectService: projects.service,
    customFields: projects.customFields,
    planning,
    governance,
    communication: communicationModule,
    documents: documentsModule,
    attachments: { write: (dirs, name, data) => onedrive.fileStore.writeAttachment(dirs, name, data) },
    download,
    organization: () => config.settings.getOrg(),
    now,
  });
  const methodologyModule = createMethodology({
    engine: onedrive.engine,
    auth,
    audit,
    projectService: projects.service,
    customFields: projects.customFields,
    notifications: projects.notifications,
    planning,
    governance,
    documents: documentsModule,
    attachments: { write: (dirs, name, data) => onedrive.fileStore.writeAttachment(dirs, name, data) },
    organization: () => config.settings.getOrg(),
    now,
  });
  const methodologyPrefs = createMethodologyPrefs({ kv: kvs.preferences, auth });
  const configuration = createSettings({ engine: onedrive.engine, auth, audit, projects, planning, governance, now });
  config.settings = configuration.settings;
  const integrationModule = createIntegration({
    auth,
    audit,
    kv: kvs.preferences,
    eventNotifications: configuration.notifications,
    now,
    enabled: (code) => moduleEnabled(code),
    projectService: projects.service,
    planning,
    governance,
    documents: documentsModule,
    communication: communicationModule,
    weather: weatherModule,
    methodology: methodologyModule,
  });
  const portfolioModule = createPortfolio({
    engine: onedrive.engine,
    auth,
    audit,
    projects,
    planning,
    governance,
    getOrg: () => config.settings.getOrg(),
    now,
  });

  // Configuration appliquée à l'interface : modules actifs, identité visuelle, formats d'affichage.
  let modulesState = {};
  const moduleEnabled = (code) => isModuleEnabled(modulesState, code);
  const onDataChanged = (listener) => onedrive.engine.onRemoteChange(listener);

  // Alertes critiques : notification quand leur nombre augmente (connexion, données modifiées par un autre poste).
  let knownCritical = null;
  const checkAlerts = async () => {
    if (onedrive.access.state() !== 'ready') return; // jamais de lecture tant que le dossier n'est pas prêt
    try {
      const { critical } = await governance.alerts.count();
      if (knownCritical !== null && critical > knownCritical) {
        notifier.notify({ level: 'warning', message: `${critical} alerte(s) critique(s) à traiter : voir la page Alertes.` });
      }
      knownCritical = critical;
    } catch {
      /* données indisponibles : aucune notification */
    }
  };
  onedrive.engine.onRemoteChange((domain) => {
    if (['risks', 'projects', 'decisions', 'settings', 'tasks'].includes(domain)) checkAlerts();
    if (domain === 'settings') refreshConfig();
  });

  let quietGuards = false;
  const guardFor = (permission, module) => () => {
    if (module && !moduleEnabled(module)) {
      notifier.notify({ level: 'info', message: 'Ce module a été désactivé par l’Administrateur.' });
      return '/';
    }
    if (auth.can(permission)) return undefined;
    // Un changement de profil (déconnexion, expiration, connexion) n'est pas une faute de l'utilisateur : retour discret à l'accueil.
    if (!quietGuards) notifier.notify({ level: 'error', message: 'Accès refusé : vos droits ne permettent pas d’ouvrir cette page.' });
    return '/';
  };
  const sessionSettings = createSessionSettings({ session, auth, audit });
  const usersView = createUsersView({ auth, accounts, sessionSettings, notifier });

  const report = (error) => notifier.notify({ level: 'error', message: toUserMessage(error) });
  const attempt = (task) => Promise.resolve().then(task).catch(report);

  const showConsent = () =>
    openConnectModal({
      onChoice: async (choice) => {
        await onedrive.access.choose(choice);
        notifier.notify(
          choice === 'deny'
            ? { level: 'info', message: 'Mode local : OneDrive n’est pas utilisé.' }
            : { level: 'success', message: 'Accès au dossier OneDrive autorisé.' },
        );
      },
    });
  const resolveConflict = (conflict) =>
    openConflictModal({
      conflict,
      onResolve: async (choices) => {
        if (conflict.type === 'copy') await onedrive.engine.resolveCopy(conflict.domain, conflict.name, choices);
        else await onedrive.engine.resolveConflict(conflict.id, choices);
        notifier.notify({ level: 'success', message: 'Conflit résolu : la version écartée reste archivée sur ce poste.' });
      },
    });
  const showDetails = () =>
    openSyncDetails({
      engine: onedrive.engine,
      onResolve: resolveConflict,
      onSync: () => attempt(async () => (await onedrive.engine.flush(), onedrive.engine.refresh())),
    });
  const dataLocationView = createDataLocationView({
    access: onedrive.access,
    location: onedrive.location,
    engine: onedrive.engine,
    notifier,
    supported: () => onedrive.fs.isSupported(),
    onShowConsent: showConsent,
    onShowDetails: showDetails,
  });
  onedrive.access.onChange((accessState) => {
    if (accessState === 'ready') {
      attempt(() => onedrive.engine.refresh());
      refreshConfig();
    }
  });

  const pageDeps = { service: projects.service, auth, notifier, onDataChanged, now, debounceMs: uiOptions.debounceMs };
  const projectList = createProjectListPage({ ...pageDeps, download, router: { navigate: (path) => router.navigate(path) } });
  const projectDashboard = createProjectDashboardPage({ ...pageDeps, router: { navigate: (path) => router.navigate(path) } });
  const nav0 = { navigate: (path) => router.navigate(path) };
  const documentsTab = (projectId) =>
    moduleEnabled('documents')
      ? documentProjectTab({ docs: documentsModule, auth, projectId, onGenerate: () => router.navigate('/documents/modeles') })
      : null;
  const communicationTab = (projectId) =>
    moduleEnabled('communication') ? communicationProjectTab({ comm: communicationModule, auth, projectId }) : null;
  const weatherTab = (projectId) => (moduleEnabled('weather') ? weatherProjectTab({ weather: weatherModule, auth, projectId }) : null);
  const methodologyTab = (projectId) =>
    moduleEnabled('methodology') && auth.can('methodology.read')
      ? methodologyProjectTab({ methods: methodologyModule, auth, notifier, projectId })
      : null;
  const projectDetail = createProjectDetailPage({
    ...pageDeps,
    router: nav0,
    documentsTab,
    communicationTab,
    weatherTab,
    methodologyTab,
    overviewPanel: (projectId) => projectOverviewPanel({ dashboard: integrationModule.projectDashboard, projectId }),
  });
  const projectForm = createProjectFormPage({ ...pageDeps, router: { navigate: (path) => router.navigate(path) } });
  const goToTemplates = () => router.navigate('/documents/modeles');
  const docPageDeps = {
    docs: documentsModule,
    prefs: documentPrefs,
    auth,
    notifier,
    download,
    onDataChanged,
    router: nav0,
    onGenerate: goToTemplates,
  };
  const documentsPage = createDocumentsPage(docPageDeps);
  const documentsSearchPage = createDocumentsPage({ ...docPageDeps, mode: 'search' });
  const documentDetailPage = createDocumentDetailPage(docPageDeps);
  const documentCreatePage = createDocumentFormPage({ docs: documentsModule, notifier, router: nav0, mode: 'create' });
  const documentEditPage = createDocumentFormPage({ docs: documentsModule, notifier, router: nav0, mode: 'edit' });
  const linkedDocumentsPage = createLinkedDocumentsPage({ docs: documentsModule });
  const documentTemplatesPage = createDocumentTemplatesPage({ docs: documentsModule, auth, notifier, router: nav0, onDataChanged });
  const documentDiffusionPage = createDocumentDiffusionPage({
    docs: documentsModule,
    auth,
    notifier,
    router: nav0,
    prefs: documentPrefs,
    onDataChanged,
  });
  /** Action « Liens et méthodes » d'un objet (risque, décision, tâche, jalon, réunion, météo). */
  const contextual = (type, id, label, projectId) =>
    contextualActions({
      entityLinks: integrationModule.entityLinks,
      methods: moduleEnabled('methodology') && auth.can('methodology.read') ? methodologyModule : null,
      auth,
      notifier,
      type,
      id,
      projectId,
      label,
    });
  const commDeps = { comm: communicationModule, auth, notifier, router: nav0, onDataChanged, contextual };
  const weatherDeps = { comm: communicationModule, weather: weatherModule, auth, notifier, router: nav0, onDataChanged, contextual };
  const projectWeatherPage = createProjectWeatherPage(weatherDeps);
  const weatherCreatePage = createWeatherEditPage({ ...weatherDeps, mode: 'create' });
  const weatherEditPage = createWeatherEditPage({ ...weatherDeps, mode: 'edit' });
  const weatherHistoryPage = createWeatherHistoryPage(weatherDeps);
  const weatherPresentationPage = createWeatherPresentationPage({ ...weatherDeps, canSaveToOneDrive: true });
  const presentationTemplatesPage = createPresentationTemplatesPage(weatherDeps);
  const presentationTemplateCreatePage = createPresentationTemplateEditPage({ ...weatherDeps, mode: 'create' });
  const presentationTemplateEditPage = createPresentationTemplateEditPage({ ...weatherDeps, mode: 'edit' });
  const weatherSettingsPage = createWeatherSettingsPage(weatherDeps);
  const methodDeps = { methods: methodologyModule, prefs: methodologyPrefs, auth, notifier, download, router: nav0, onDataChanged };
  const methodLibraryPage = createMethodologyLibraryPage(methodDeps);
  const methodSearchPage = createMethodologyLibraryPage({ ...methodDeps, mode: 'search' });
  const methodDetailPage = createMethodologyDetailPage(methodDeps);
  const methodCreatePage = createMethodologyFormPage({ ...methodDeps, mode: 'create' });
  const methodEditPage = createMethodologyFormPage({ ...methodDeps, mode: 'edit' });
  const methodRecommendationsPage = createMethodologyRecommendationsPage(methodDeps);
  const methodDashboardPage = createMethodologyDashboardPage(methodDeps);
  const methodTemplatesPage = createMethodologyTemplatesPage(methodDeps);
  const methodSettingsPage = createMethodologySettingsPage(methodDeps);
  const communicationDashboardPage = createCommunicationDashboardPage({ comm: communicationModule, docs: documentsModule, router: nav0 });
  const communicationListPage = createCommunicationListPage({ comm: communicationModule, auth, router: nav0 });
  const communicationDetailPage = createCommunicationDetailPage(commDeps);
  const communicationCreatePage = createCommunicationFormPage({ ...commDeps, mode: 'create' });
  const communicationEditPage = createCommunicationFormPage({ ...commDeps, mode: 'edit' });
  const deliveryHistoryPage = createDeliveryHistoryPage({ comm: communicationModule, router: nav0 });
  const stakeholdersPage = createStakeholdersPage(commDeps);
  const stakeholderMatrixPage = createStakeholderMatrixPage(commDeps);
  const communicationPlanPage = createCommunicationPlanPage(commDeps);
  const meetingsPage = createMeetingsPage(commDeps);
  const meetingCreatePage = createMeetingsPage({ ...commDeps, autoCreate: true });
  const meetingDetailPage = createMeetingDetailPage(commDeps);
  const communicationNotificationsPage = createCommunicationNotificationsPage({ ...commDeps, prefs: communicationPrefs });
  const documentSettingsView = createDocumentSettingsView({
    docs: documentsModule,
    notifier,
    router: nav0,
    linkAccount: (resourceId, login) => projects.service.linkResourceAccount(resourceId, login),
  });
  const planningPage = createPlanningPage({
    ...pageDeps,
    service: planning.service,
    contextual,
    router: { navigate: (path) => router.navigate(path) },
  });
  const planningSettingsView = createPlanningSettingsView({
    settings: planning.settings,
    notifier,
    router: { navigate: (path) => router.navigate(path) },
  });
  const governanceShell = createGovernanceShell({
    views: {
      risques: createRisksView({ risks: governance.risks }),
      matrice: createMatrixView({ risks: governance.risks }),
      actions: createActionsView({ risks: governance.risks }),
      decisions: createDecisionsView({ decisions: governance.decisions }),
      changements: createChangeRequestsView({ changes: governance.changes }),
      comite: createSteeringCommitteeView({ meetings: governance.meetings }),
      historique: createGovernanceAuditView({ history: governance.history }),
    },
    getProject: governance.getProject,
    listResources: governance.listResources,
    contextual,
    docsHref: (type, id) => (moduleEnabled('documents') && auth.can('documents.read') ? `#/documents/lies/${type}/${id}` : null),
    auth,
    notifier,
    router: { navigate: (path) => router.navigate(path) },
    onDataChanged,
    now,
  });
  const alertsPage = createAlertsPage({
    alerts: governance.alerts,
    listProjects: governance.listProjects,
    auth,
    notifier,
    router: { navigate: (path) => router.navigate(path) },
    onDataChanged,
  });
  const governanceSettingsView = createGovernanceSettingsView({
    settings: governance.settings,
    notifier,
    router: { navigate: (path) => router.navigate(path) },
  });
  const nav = { navigate: (path) => router.navigate(path) };
  const pfDeps = { service: portfolioModule.portfolio, auth, notifier, router: nav, onDataChanged };
  const portfolioDashboard = createPortfolioDashboardPage({
    ...pfDeps,
    overviewPanel: (projectIds) => portfolioOverviewPanel({ dashboard: integrationModule.portfolioDashboard, projectIds }),
  });
  const prioritizationPage = createPrioritizationPage(pfDeps);
  const mappingPage = createMappingPage(pfDeps);
  const portfolioListPage = createPortfolioListPage({ ...pfDeps, listResources: projects.service.listResources });
  const portfolioDetailPage = createPortfolioDetailPage(pfDeps);
  const reportsDeps = {
    service: portfolioModule.portfolio,
    reports: portfolioModule.reports,
    exports: portfolioModule.exports,
    download,
    auth,
    notifier,
    router: nav,
  };
  const reportsPage = createReportsPage(reportsDeps);
  const exportCenterPage = createExportCenterPage(reportsDeps);
  const onConfigChanged = () => refreshConfig();
  const customFieldsPage = createCustomFieldsPage({ fields: configuration.fields, notifier, router: nav, onConfigChanged });
  const valueListsPage = createValueListsPage({ fields: configuration.fields, notifier, router: nav });
  const workflowsPage = createWorkflowsPage({
    workflows: configuration.workflows,
    listProjects: governance.listProjects,
    auth,
    notifier,
    router: nav,
    onConfigChanged,
  });
  const templatesPage = createTemplatesPage({
    templates: configuration.templates,
    listResources: projects.service.listResources,
    suggestCode: projects.service.suggestCode,
    auth,
    notifier,
    router: nav,
  });
  const settingsPage = createSettingsPage({
    settings: configuration.settings,
    notifications: configuration.notifications,
    notifier,
    router: nav,
    download,
    onConfigChanged,
  });
  const bellHolder = {};
  const notificationsPage = createUnifiedNotificationsPage({
    notifications: integrationModule.notifications,
    notifier,
    onChanged: () => bellHolder.bell?.refresh(true),
  });
  const searchPage = createSearchResultsPage({ search: integrationModule.search, router: nav0 });

  const outlet = win.document.createElement('main');
  const router = createRouter({
    win,
    outlet,
    routes: [
      { path: '/', title: 'Accueil', render: homeView },
      // Routes statiques avant les routes à paramètres (/projets/:id) : l'ordre fait foi.
      { path: '/projets', title: 'Projets', permission: 'projects.read', guard: guardFor('projects.read'), render: projectList },
      {
        path: '/projets/tableau-de-bord',
        title: 'Tableau de bord des projets',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: projectDashboard,
      },
      {
        path: '/projets/nouveau',
        title: 'Nouveau projet',
        permission: 'projects.create',
        guard: guardFor('projects.create'),
        render: projectForm,
      },
      {
        path: '/projets/:id/planning/:vue',
        title: 'Planning',
        permission: 'projects.read',
        guard: guardFor('projects.read', 'planning'),
        render: planningPage,
      },
      {
        path: '/projets/:id/gouvernance/:vue',
        title: 'Gouvernance',
        permission: 'projects.read',
        guard: guardFor('projects.read', 'governance'),
        render: governanceShell,
      },
      {
        path: '/portefeuille',
        title: 'Portefeuille',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: portfolioDashboard,
      },
      {
        path: '/portefeuille/liste',
        title: 'Portefeuilles',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: portfolioListPage,
      },
      {
        path: '/portefeuille/priorisation',
        title: 'Priorisation',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: prioritizationPage,
      },
      {
        path: '/portefeuille/cartographie',
        title: 'Cartographie',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: mappingPage,
      },
      {
        path: '/portefeuille/:id',
        title: 'Portefeuille',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: portfolioDetailPage,
      },
      { path: '/rapports', title: 'Rapports', permission: 'projects.read', guard: guardFor('projects.read'), render: reportsPage },
      {
        path: '/rapports/exports',
        title: 'Centre d’export',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: exportCenterPage,
      },
      {
        path: '/alertes',
        title: 'Alertes',
        permission: 'projects.read',
        guard: guardFor('projects.read', 'governance'),
        render: alertsPage,
      },
      {
        path: '/methodes',
        title: 'Boîte à outils méthodologique',
        permission: 'methodology.read',
        guard: guardFor('methodology.read', 'methodology'),
        render: methodLibraryPage,
      },
      {
        path: '/methodes/recherche',
        title: 'Recherche de fiches méthode',
        permission: 'methodology.read',
        guard: guardFor('methodology.read', 'methodology'),
        render: methodSearchPage,
      },
      {
        path: '/methodes/recommandations',
        title: 'Méthodes recommandées',
        permission: 'methodology.read',
        guard: guardFor('methodology.read', 'methodology'),
        render: methodRecommendationsPage,
      },
      {
        path: '/methodes/tableau-de-bord',
        title: 'Utilisation de la boîte à outils',
        permission: 'methodology.read',
        guard: guardFor('methodology.read', 'methodology'),
        render: methodDashboardPage,
      },
      {
        path: '/methodes/modeles',
        title: 'Modèles méthodologiques',
        permission: 'methodology.read',
        guard: guardFor('methodology.read', 'methodology'),
        render: methodTemplatesPage,
      },
      {
        path: '/methodes/nouvelle',
        title: 'Nouvelle fiche méthode',
        permission: 'methodology.create',
        guard: guardFor('methodology.create', 'methodology'),
        render: methodCreatePage,
      },
      {
        path: '/methodes/:id/modifier',
        title: 'Modifier la fiche méthode',
        permission: 'methodology.update',
        guard: guardFor('methodology.update', 'methodology'),
        render: methodEditPage,
      },
      {
        path: '/methodes/:id',
        title: 'Fiche méthode',
        permission: 'methodology.read',
        guard: guardFor('methodology.read', 'methodology'),
        render: methodDetailPage,
      },
      {
        path: '/parametres/methodes',
        title: 'Taxonomie et réglages des méthodes',
        permission: 'methodology.taxonomy',
        guard: guardFor('methodology.taxonomy', 'methodology'),
        render: methodSettingsPage,
      },
      {
        path: '/meteo',
        title: 'Météo des projets',
        permission: 'weather.read',
        guard: guardFor('weather.read', 'weather'),
        render: projectWeatherPage,
      },
      {
        path: '/meteo/:projectId/nouvelle',
        title: 'Nouvelle météo',
        permission: 'weather.create',
        guard: guardFor('weather.create', 'weather'),
        render: weatherCreatePage,
      },
      {
        path: '/meteo/:projectId/historique',
        title: 'Historique des météos',
        permission: 'weather.read',
        guard: guardFor('weather.read', 'weather'),
        render: weatherHistoryPage,
      },
      {
        path: '/meteo/:projectId/presentation',
        title: 'Présentation PowerPoint',
        permission: 'weather.read',
        guard: guardFor('weather.read', 'weather'),
        render: weatherPresentationPage,
      },
      {
        path: '/meteo/:projectId/:weatherId/modifier',
        title: 'Modifier la météo',
        permission: 'weather.read',
        guard: guardFor('weather.read', 'weather'),
        render: weatherEditPage,
      },
      {
        path: '/meteo/:projectId',
        title: 'Météo du projet',
        permission: 'weather.read',
        guard: guardFor('weather.read', 'weather'),
        render: projectWeatherPage,
      },
      {
        path: '/parametres/presentations',
        title: 'Modèles de présentation',
        permission: 'weather.read',
        guard: guardFor('weather.read', 'weather'),
        render: presentationTemplatesPage,
      },
      {
        path: '/parametres/presentations/nouveau',
        title: 'Nouveau modèle de présentation',
        permission: 'weather.templates',
        guard: guardFor('weather.templates', 'weather'),
        render: presentationTemplateCreatePage,
      },
      {
        path: '/parametres/presentations/:id',
        title: 'Modifier le modèle de présentation',
        permission: 'weather.templates',
        guard: guardFor('weather.templates', 'weather'),
        render: presentationTemplateEditPage,
      },
      {
        path: '/parametres/meteo',
        title: 'Règles de la météo',
        permission: 'weather.settings',
        guard: guardFor('weather.settings', 'weather'),
        render: weatherSettingsPage,
      },
      {
        path: '/communication',
        title: 'Communication',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: communicationDashboardPage,
      },
      {
        path: '/communication/plan',
        title: 'Plan de communication',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: communicationPlanPage,
      },
      {
        path: '/communication/plan/:projectId',
        title: 'Plan de communication',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: communicationPlanPage,
      },
      {
        path: '/communication/parties-prenantes',
        title: 'Parties prenantes',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: stakeholdersPage,
      },
      {
        path: '/communication/matrice',
        title: 'Matrice des parties prenantes',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: stakeholderMatrixPage,
      },
      {
        path: '/communication/liste',
        title: 'Communications',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: communicationListPage,
      },
      {
        path: '/communication/nouveau',
        title: 'Nouvelle communication',
        permission: 'communication.create',
        guard: guardFor('communication.create', 'communication'),
        render: communicationCreatePage,
      },
      {
        path: '/communication/reunions',
        title: 'Réunions',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: meetingsPage,
      },
      {
        path: '/communication/reunions/:id',
        title: 'Réunion',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: meetingDetailPage,
      },
      {
        path: '/communication/notifications',
        title: 'Notifications de communication',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: communicationNotificationsPage,
      },
      {
        path: '/communication/diffusions',
        title: 'Historique des diffusions',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: deliveryHistoryPage,
      },
      {
        path: '/communication/:id/modifier',
        title: 'Modifier la communication',
        permission: 'communication.update',
        guard: guardFor('communication.update', 'communication'),
        render: communicationEditPage,
      },
      {
        path: '/communication/:id',
        title: 'Communication',
        permission: 'communication.read',
        guard: guardFor('communication.read', 'communication'),
        render: communicationDetailPage,
      },
      {
        path: '/projets/:id/communication/nouvelle',
        title: 'Nouvelle communication',
        permission: 'communication.create',
        guard: guardFor('communication.create', 'communication'),
        render: communicationCreatePage,
      },
      {
        path: '/projets/:id/reunions/nouvelle',
        title: 'Nouvelle réunion',
        permission: 'communication.meetings',
        guard: guardFor('communication.meetings', 'communication'),
        render: meetingCreatePage,
      },
      {
        path: '/documents',
        title: 'Documents',
        permission: 'documents.read',
        guard: guardFor('documents.read', 'documents'),
        render: documentsPage,
      },
      {
        path: '/documents/recherche',
        title: 'Recherche de documents',
        permission: 'documents.read',
        guard: guardFor('documents.read', 'documents'),
        render: documentsSearchPage,
      },
      {
        path: '/documents/nouveau',
        title: 'Nouveau document',
        permission: 'documents.create',
        guard: guardFor('documents.create', 'documents'),
        render: documentCreatePage,
      },
      {
        path: '/documents/modeles',
        title: 'Modèles de documents',
        permission: 'documents.read',
        guard: guardFor('documents.read', 'documents'),
        render: documentTemplatesPage,
      },
      {
        path: '/documents/diffusion',
        title: 'Diffusion et notifications',
        permission: 'documents.read',
        guard: guardFor('documents.read', 'documents'),
        render: documentDiffusionPage,
      },
      {
        path: '/parametres/documents',
        title: 'Réglages des documents',
        permission: 'settings.global.update',
        guard: guardFor('settings.global.update', 'documents'),
        render: documentSettingsView,
      },
      {
        path: '/documents/lies/:type/:entityId',
        title: 'Documents liés',
        permission: 'documents.read',
        guard: guardFor('documents.read', 'documents'),
        render: linkedDocumentsPage,
      },
      {
        path: '/documents/:id/modifier',
        title: 'Modifier le document',
        permission: 'documents.update',
        guard: guardFor('documents.update', 'documents'),
        render: documentEditPage,
      },
      {
        path: '/documents/:id',
        title: 'Document',
        permission: 'documents.read',
        guard: guardFor('documents.read', 'documents'),
        render: documentDetailPage,
      },
      {
        path: '/projets/:id/documents/nouveau',
        title: 'Nouveau document',
        permission: 'documents.create',
        guard: guardFor('documents.create', 'documents'),
        render: documentCreatePage,
      },
      {
        path: '/projets/:id/documents/bibliotheque',
        title: 'Documents du projet',
        permission: 'documents.read',
        guard: guardFor('documents.read', 'documents'),
        render: documentsPage,
      },
      {
        path: '/projets/:id/modifier',
        title: 'Modifier le projet',
        permission: 'projects.update',
        guard: guardFor('projects.update'),
        render: projectForm,
      },
      {
        path: '/projets/:id/:onglet',
        title: 'Projet',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: projectDetail,
      },
      { path: '/projets/:id', title: 'Projet', permission: 'projects.read', guard: guardFor('projects.read'), render: projectDetail },
      {
        path: '/parametres/planning',
        title: 'Réglages du planning',
        permission: 'settings.global.update',
        guard: guardFor('settings.global.update', 'planning'),
        render: planningSettingsView,
      },
      {
        path: '/parametres/gouvernance',
        title: 'Réglages de la gouvernance',
        permission: 'settings.global.update',
        guard: guardFor('settings.global.update', 'governance'),
        render: governanceSettingsView,
      },
      {
        path: '/parametres/champs-personnalises',
        title: 'Champs personnalisés',
        permission: 'settings.global.update',
        guard: guardFor('settings.global.update'),
        render: customFieldsPage,
      },
      {
        path: '/parametres',
        title: 'Paramétrage',
        permission: 'settings.global.update',
        guard: guardFor('settings.global.update'),
        render: settingsPage,
      },
      {
        path: '/parametres/workflows',
        title: 'Workflows',
        permission: 'settings.global.update',
        guard: guardFor('settings.global.update'),
        render: workflowsPage,
      },
      {
        path: '/parametres/listes-de-valeurs',
        title: 'Listes de valeurs',
        permission: 'settings.limited',
        guard: guardFor('settings.limited'),
        render: valueListsPage,
      },
      {
        path: '/parametres/modeles',
        title: 'Modèles de projet',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: templatesPage,
      },
      {
        path: '/recherche',
        title: 'Recherche',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: searchPage,
      },
      {
        path: '/notifications',
        title: 'Notifications',
        permission: 'projects.read',
        guard: guardFor('projects.read'),
        render: notificationsPage,
      },
      {
        path: '/parametres/utilisateurs',
        title: 'Utilisateurs',
        permission: 'users.manage',
        guard: guardFor('users.manage'),
        render: usersView,
      },
      {
        path: '/parametres/emplacement',
        title: 'Emplacement des données',
        permission: 'onedrive.select-folder',
        guard: guardFor('onedrive.select-folder'),
        render: dataLocationView,
      },
    ],
    notFound: { title: 'Page introuvable', render: notFoundView },
  });

  const promptPasswordChange = () =>
    openChangePasswordModal({
      forced: true,
      onSubmit: ({ current, next }) =>
        auth.changePassword(current, next).then(() => notifier.notify({ level: 'success', message: 'Mot de passe modifié.' })),
    });

  const actions = {
    selectProfile: (roleId) =>
      attempt(async () => {
        if (roleId === auth.state().profile) return;
        if (roleId === DEFAULT_ROLE) return auth.logout();
        if (auth.state().user) await auth.logout();
        if (roleId === 'admin' && (await accounts.needsBootstrap())) {
          return openBootstrapModal({
            onSubmit: async (values) => {
              await accounts.bootstrapAdmin(values);
              await auth.login({ roleId: 'admin', login: values.login, password: values.password });
            },
          });
        }
        return openLoginModal({ roleId, onSubmit: (credentials) => auth.login({ roleId, ...credentials }) });
      }),
    logout: () => attempt(() => auth.logout()),
    changePassword: () =>
      openChangePasswordModal({
        onSubmit: ({ current, next }) =>
          auth.changePassword(current, next).then(() => notifier.notify({ level: 'success', message: 'Mot de passe modifié.' })),
      }),
  };

  /** Nom de l'objet d'une page `/projets/:id`, `/documents/:id`, `/methodes/:id` (lecture directe, droits appliqués). */
  const objectLabel = async (path) => {
    const m = /^\/(projets|documents|methodes)\/([^/]+)$/.exec(path);
    if (!m) return null;
    try {
      if (m[1] === 'projets') return (await projects.service.get(m[2])).name;
      if (m[1] === 'documents') return (await documentsModule.service.get(m[2])).title;
      return (await methodologyModule.cards.get(m[2])).title;
    } catch {
      return null;
    }
  };
  const globalSearchBox = globalSearch({ router });
  const bell = notificationBell({ notifications: integrationModule.notifications, router, now });
  bellHolder.bell = bell;
  const crumbs = breadcrumb({ router, resolveLabel: objectLabel });
  let stopFocus = () => {};
  router.onChange((route) => {
    stopFocus();
    stopFocus = watchFocus(outlet, route.query?.focus);
  });
  onedrive.engine.onRemoteChange(() => bell.schedule());
  onedrive.engine.onChange(() => bell.schedule());
  auth.onChange(() => bell.refresh(true));
  const shell = appShell({
    store,
    router,
    notifier,
    outlet,
    search: globalSearchBox,
    bell,
    crumbs,
    navItems: [
      { path: '/', label: 'Accueil', icon: 'accueil' },
      { path: '/projets', group: 'pilotage', label: 'Projets', icon: 'projet', permission: 'projects.read' },
      { path: '/projets/tableau-de-bord', group: 'pilotage', label: 'Tableau de bord', icon: 'portefeuille', permission: 'projects.read' },
      { path: '/portefeuille', group: 'pilotage', label: 'Portefeuille', icon: 'portefeuille', permission: 'projects.read' },
      { path: '/rapports', group: 'pilotage', label: 'Rapports', icon: 'documents', permission: 'projects.read' },
      {
        path: '/documents',
        group: 'collaboration',
        label: 'Documents',
        icon: 'documents',
        permission: 'documents.read',
        module: 'documents',
      },
      {
        path: '/communication',
        group: 'collaboration',
        label: 'Communication',
        icon: 'accueil',
        permission: 'communication.read',
        module: 'communication',
      },
      {
        path: '/methodes',
        group: 'collaboration',
        label: 'Méthodes',
        icon: 'documents',
        permission: 'methodology.read',
        module: 'methodology',
      },
      {
        path: '/meteo',
        group: 'collaboration',
        label: 'Météo projet',
        icon: 'portefeuille',
        permission: 'weather.read',
        module: 'weather',
      },
      {
        path: '/parametres/presentations',
        group: 'parametrage',
        label: 'Modèles de présentation',
        icon: 'documents',
        permission: 'weather.read',
        module: 'weather',
      },
      { path: '/alertes', group: 'pilotage', label: 'Alertes', icon: 'risque', permission: 'projects.read', module: 'governance' },
      { path: '/parametres/modeles', group: 'parametrage', label: 'Modèles de projet', icon: 'projet', permission: 'projects.read' },
      { path: '/notifications', group: 'collaboration', label: 'Notifications', icon: 'accueil', permission: 'projects.read' },
      { path: '/parametres/utilisateurs', group: 'parametrage', label: 'Utilisateurs', icon: 'parametres', permission: 'users.manage' },
      {
        path: '/parametres/emplacement',
        group: 'parametrage',
        label: 'Emplacement des données',
        icon: 'nuage',
        permission: 'onedrive.select-folder',
      },
      {
        path: '/parametres/planning',
        group: 'parametrage',
        label: 'Réglages du planning',
        icon: 'planning',
        permission: 'settings.global.update',
        module: 'planning',
      },
      {
        path: '/parametres/gouvernance',
        group: 'parametrage',
        label: 'Réglages de la gouvernance',
        icon: 'risque',
        permission: 'settings.global.update',
        module: 'governance',
      },
      {
        path: '/parametres/methodes',
        group: 'parametrage',
        label: 'Taxonomie des méthodes',
        icon: 'parametres',
        permission: 'methodology.taxonomy',
        module: 'methodology',
      },
      {
        path: '/parametres/meteo',
        group: 'parametrage',
        label: 'Règles de la météo',
        icon: 'parametres',
        permission: 'weather.settings',
        module: 'weather',
      },
      {
        path: '/parametres/documents',
        group: 'parametrage',
        label: 'Réglages des documents',
        icon: 'documents',
        permission: 'settings.global.update',
        module: 'documents',
      },
      { path: '/parametres', group: 'parametrage', label: 'Paramétrage', icon: 'parametres', permission: 'settings.global.update' },
      {
        path: '/parametres/champs-personnalises',
        group: 'parametrage',
        label: 'Champs personnalisés',
        icon: 'parametres',
        permission: 'settings.global.update',
      },
      { path: '/parametres/workflows', group: 'parametrage', label: 'Workflows', icon: 'decision', permission: 'settings.global.update' },
      {
        path: '/parametres/listes-de-valeurs',
        group: 'parametrage',
        label: 'Listes de valeurs',
        icon: 'taches',
        permission: 'settings.limited',
      },
    ],
    moduleEnabled,
    profile: h(
      'div',
      { class: 'header-tools' },
      syncStatus({
        access: onedrive.access,
        engine: onedrive.engine,
        onActivate: (accessState) => {
          if (accessState === 'consent-needed' || accessState === 'declined') return showConsent();
          if (accessState === 'permission-needed') {
            return attempt(async () => {
              await onedrive.access.reactivate();
              notifier.notify({ level: 'success', message: 'Accès au dossier OneDrive rétabli.' });
            });
          }
          if (accessState === 'unconfigured') {
            if (auth.can('onedrive.select-folder')) return router.navigate('/parametres/emplacement');
            return notifier.notify({ level: 'info', message: 'Demandez à un administrateur de choisir le dossier OneDrive sur ce poste.' });
          }
          if (accessState === 'unsupported')
            return notifier.notify({
              level: 'warning',
              message: 'Ce navigateur ne permet pas l’accès aux dossiers. Utilisez Microsoft Edge ou Google Chrome.',
            });
          return showDetails();
        },
      }),
      profileButton({ store, actions }),
    ),
  });

  const darken = (hex, factor = 0.82) =>
    `#${[1, 3, 5]
      .map((i) =>
        Math.round(parseInt(hex.slice(i, i + 2), 16) * factor)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  /** Identité visuelle de l'organisation : couleurs, nom et logo (le nom « ProjetFlow » reste tant que rien n'est personnalisé). */
  function applyBranding(org) {
    const style = win.document.documentElement.style;
    // Variables de MARQUE (thème clair seulement, voir tokens.css) : le thème sombre garde ses couleurs contrastées.
    style.setProperty('--brand-primary', org.colors.primary);
    style.setProperty('--brand-primary-hover', darken(org.colors.primary));
    style.setProperty('--brand-accent', org.colors.accent);
    const brand = shell.element.querySelector('.brand');
    if (!brand) return;
    brand.replaceChildren(
      ...(org.logo ? [h('img', { src: org.logo, alt: '', class: 'brand__logo', height: 28 })] : []),
      org.name !== DEFAULT_ORG.name ? org.name : 'ProjetFlow',
    );
  }
  async function refreshConfig() {
    if (onedrive.access.state() !== 'ready') return;
    try {
      const [org, modules] = await Promise.all([configuration.settings.getOrg(), configuration.settings.getModules()]);
      modulesState = modules;
      setDisplayFormat({ dateFormat: org.dateFormat, timezone: org.timezone });
      applyBranding(org);
      shell.refreshNav();
    } catch {
      /* configuration indisponible : valeurs par défaut conservées */
    }
  }

  auth.onChange((state, { reason }) => {
    store.setState({ profile: state.profile, user: state.user, mustChangePassword: state.mustChangePassword });
    if (reason === 'login') {
      notifier.notify({ level: 'success', message: `Connecté : ${state.user.displayName}.` });
      knownCritical = null;
      checkAlerts();
      refreshConfig();
    }
    if (reason === 'logout') notifier.notify({ level: 'info', message: 'Vous êtes déconnecté.' });
    if (reason === 'expired') notifier.notify({ level: 'warning', message: 'Votre session a expiré. Reconnectez-vous.' });
    if (['login', 'logout', 'expired'].includes(reason)) {
      quietGuards = true; // droits et actions de la page à jour, sans message d'erreur
      try {
        router.refresh();
      } finally {
        quietGuards = false;
      }
    }
    // Page devenue interdite (déconnexion, expiration, changement de rôle) : retour à l'accueil.
    const route = router.current();
    if (route?.permission && !auth.can(route.permission)) router.navigate('/');
    if (state.mustChangePassword && reason !== 'password') setTimeout(promptPasswordChange, 0);
  });

  let removeErrorHandlers = () => {};
  let timer = null;
  const onActivity = () => auth.noteActivity().catch(() => {});
  const onVisible = () => auth.checkExpiry();

  return {
    store,
    router,
    notifier,
    auth,
    accounts,
    accountStore: accounts_,
    audit,
    session,
    onedrive,
    projects,
    planning,
    governance,
    documents: documentsModule,
    communication: communicationModule,
    weather: weatherModule,
    methodology: methodologyModule,
    integration: integrationModule,
    configuration,
    refreshConfig,
    portfolio: portfolioModule,
    async start() {
      root.replaceChildren(shell.element);
      removeErrorHandlers = installGlobalErrorHandlers(win, notifier);
      ACTIVITY_EVENTS.forEach((name) => win.document.addEventListener(name, onActivity, true));
      win.document.addEventListener('visibilitychange', onVisible);
      timer = setInterval(() => auth.checkExpiry(), EXPIRY_CHECK_MS);
      timer.unref?.();
      // La session est restaurée avant le routeur : un lien direct vers une page protégée est jugé sur le bon profil.
      await attempt(() => auth.restore());
      router.start();
      // Accès OneDrive : fenêtre de consentement si un dossier est connu sans autorisation en cours.
      if ((await attempt(() => onedrive.access.restore())) === 'consent-needed') showConsent();
      if (await accounts.needsBootstrap().catch(() => false)) {
        notifier.notify({
          level: 'info',
          message: 'Première configuration : choisissez le profil Administrateur pour créer le premier compte.',
        });
      }
    },
    stop() {
      stopFocus();
      globalSearchBox.destroy();
      router.stop();
      onedrive.engine.stop();
      removeErrorHandlers();
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach((name) => win.document.removeEventListener(name, onActivity, true));
      win.document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
