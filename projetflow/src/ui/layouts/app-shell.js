import { h } from '../../core/dom.js';
import { toastHost } from '../components/toast-host.js';
import { mainMenu } from '../components/main-menu.js';
import { can } from '../../security/permissions.js';

/**
 * Coquille applicative : en-tête (marque, recherche globale, notifications, profil), menu principal groupé, fil d'Ariane,
 * zone principale (`outlet`) et notifications éphémères.
 */
export function appShell({
  store,
  router,
  notifier,
  outlet,
  navItems,
  profile,
  search = null,
  bell = null,
  crumbs = null,
  moduleEnabled = () => true,
}) {
  const menu = mainMenu({ items: navItems, can: (permission) => can(store.getState().profile, permission), moduleEnabled });
  const syncNav = () => menu.refresh();
  store.subscribe(syncNav);

  const header = h(
    'header',
    { class: 'app-header' },
    h('a', { class: 'brand', href: '#/' }, 'ProjetFlow'),
    search?.element ?? null,
    h('div', { class: 'app-header__actions' }, bell?.element ?? null, profile),
  );

  outlet.classList.add('app-main');
  outlet.id = 'contenu';
  outlet.tabIndex = -1;

  router.onChange((route) => {
    menu.markActive(route);
    search?.sync(route);
    crumbs?.update(route);
  });

  const element = h(
    'div',
    { class: 'app-shell' },
    h('a', { class: 'skip-link', href: '#contenu' }, 'Aller au contenu'),
    header,
    h('div', { class: 'app-nav' }, menu.element),
    crumbs?.element ?? null,
    outlet,
    toastHost(notifier),
  );
  return { element, refreshNav: syncNav };
}
