import { createStore } from './core/store.js';
import { createRouter } from './core/router.js';
import { createNotifier } from './core/notifications.js';
import { installGlobalErrorHandlers, toUserMessage } from './core/errors.js';
import { openLocalDb, localStores } from './core/idb.js';
import { DEFAULT_ROLE } from './security/roles.js';
import { PBKDF2_ITERATIONS } from './security/crypto.js';
import { createAuditLog, createOutboxAuditSink } from './security/audit.js';
import { createLockout } from './security/lockout.js';
import { createSessionManager } from './security/session.js';
import { createIdbAccountStore } from './security/account-store.js';
import { createAccountService } from './security/accounts.js';
import { createAuthService } from './security/auth.js';
import { appShell } from './ui/layouts/app-shell.js';
import { profileButton } from './ui/components/profile-button.js';
import { openLoginModal } from './ui/components/login-modal.js';
import { openBootstrapModal, openChangePasswordModal } from './ui/components/account-modals.js';
import { homeView } from './modules/home/home-view.js';
import { notFoundView } from './modules/not-found/not-found-view.js';
import { createUsersView } from './modules/settings/users.js';
import { createDataLocationView } from './modules/settings/data-location.js';
import { createOneDrive } from './onedrive/index.js';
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

  const audit = createAuditLog({ sink: createOutboxAuditSink(kvs.auditOutbox), now });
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
    win,
  });

  const guardFor = (permission) => () => {
    if (auth.can(permission)) return undefined;
    notifier.notify({ level: 'error', message: 'Accès refusé : vos droits ne permettent pas d’ouvrir cette page.' });
    return '/';
  };
  const usersView = createUsersView({ auth, accounts, session, notifier });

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
    if (accessState === 'ready') attempt(() => onedrive.engine.refresh());
  });

  const outlet = win.document.createElement('main');
  const router = createRouter({
    win,
    outlet,
    routes: [
      { path: '/', title: 'Accueil', render: homeView },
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

  const shell = appShell({
    store,
    router,
    notifier,
    outlet,
    navItems: [
      { path: '/', label: 'Accueil', icon: 'accueil' },
      { path: '/parametres/utilisateurs', label: 'Utilisateurs', icon: 'parametres', permission: 'users.manage' },
      { path: '/parametres/emplacement', label: 'Emplacement des données', icon: 'nuage', permission: 'onedrive.select-folder' },
    ],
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

  auth.onChange((state, { reason }) => {
    store.setState({ profile: state.profile, user: state.user, mustChangePassword: state.mustChangePassword });
    if (reason === 'login') notifier.notify({ level: 'success', message: `Connecté : ${state.user.displayName}.` });
    if (reason === 'logout') notifier.notify({ level: 'info', message: 'Vous êtes déconnecté.' });
    if (reason === 'expired') notifier.notify({ level: 'warning', message: 'Votre session a expiré. Reconnectez-vous.' });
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
      router.stop();
      onedrive.engine.stop();
      removeErrorHandlers();
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach((name) => win.document.removeEventListener(name, onActivity, true));
      win.document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
