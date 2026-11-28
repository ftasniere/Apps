import { h } from '../../core/dom.js';
import { toastHost } from '../components/toast-host.js';
import { icon } from '../icons/icons.js';
import { can } from '../../security/permissions.js';

/** Coquille applicative : en-tête, navigation, zone principale (`outlet`), notifications. */
export function appShell({ store, router, notifier, outlet, navItems, profile, moduleEnabled = () => true }) {
  const links = navItems.map((item) =>
    h('a', { class: 'nav__link', href: `#${item.path}`, 'data-path': item.path }, icon(item.icon), item.label),
  );
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navigation principale' }, ...links);

  // Les liens réservés sont masqués selon le profil (confort : la protection réelle est dans le routeur et les services).
  const syncNav = () =>
    links.forEach((a, i) => {
      const denied = navItems[i].permission ? !can(store.getState().profile, navItems[i].permission) : false;
      a.hidden = denied || (navItems[i].module ? !moduleEnabled(navItems[i].module) : false);
    });
  syncNav();
  store.subscribe(syncNav);

  const header = h(
    'header',
    { class: 'app-header' },
    h('a', { class: 'brand', href: '#/' }, 'ProjetFlow'),
    nav,
    h('div', { class: 'app-header__actions' }, profile),
  );

  outlet.classList.add('app-main');
  outlet.id = 'contenu';
  outlet.tabIndex = -1;

  // Lien actif : le plus précis (le plus long) qui correspond à la route (/projets/xyz → « Projets »).
  const markActive = (route) => {
    const path = route.location;
    const matching = links.filter((a) => a.dataset.path === path || (a.dataset.path !== '/' && path.startsWith(`${a.dataset.path}/`)));
    const best = matching.sort((a, b) => b.dataset.path.length - a.dataset.path.length)[0];
    links.forEach((a) => (a === best ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  };
  router.onChange(markActive);

  const element = h(
    'div',
    { class: 'app-shell' },
    h('a', { class: 'skip-link', href: '#contenu' }, 'Aller au contenu'),
    header,
    outlet,
    toastHost(notifier),
  );
  return { element, refreshNav: syncNav };
}
