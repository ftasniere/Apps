import { createStore } from './core/store.js';
import { createRouter } from './core/router.js';
import { createNotifier } from './core/notifications.js';
import { installGlobalErrorHandlers } from './core/errors.js';
import { DEFAULT_PROFILE } from './core/profiles.js';
import { appShell } from './ui/layouts/app-shell.js';
import { homeView } from './modules/home/home-view.js';
import { notFoundView } from './modules/not-found/not-found-view.js';
import { openProfileDialog } from './modules/profile/profile-dialog.js';

const NAV_ITEMS = [{ path: '/', label: 'Accueil', icon: 'accueil' }];
const ROUTES = [{ path: '/', title: 'Accueil', render: homeView }];

/** Assemble l'application (composition root). Aucune logique métier ici. */
export function createApp({ root, win = window }) {
  const store = createStore({ profile: DEFAULT_PROFILE });
  const notifier = createNotifier();
  const outlet = win.document.createElement('main');
  const router = createRouter({ win, outlet, routes: ROUTES, notFound: { title: 'Page introuvable', render: notFoundView } });
  const shell = appShell({ store, router, notifier, outlet, navItems: NAV_ITEMS, onOpenProfile: () => openProfileDialog({ store }) });
  let removeErrorHandlers = () => {};

  return {
    store,
    router,
    notifier,
    start() {
      root.replaceChildren(shell.element);
      removeErrorHandlers = installGlobalErrorHandlers(win, notifier);
      router.start();
    },
    stop() {
      router.stop();
      removeErrorHandlers();
    },
  };
}
