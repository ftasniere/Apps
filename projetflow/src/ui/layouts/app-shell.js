import { h, bind } from '../../core/dom.js';
import { button } from '../components/button.js';
import { toastHost } from '../components/toast-host.js';
import { icon } from '../icons/icons.js';
import { profileLabel } from '../../core/profiles.js';

/** Coquille applicative : en-tête, navigation, zone principale (`outlet`), notifications. */
export function appShell({ store, router, notifier, outlet, navItems, onOpenProfile }) {
  const links = navItems.map((item) =>
    h('a', { class: 'nav__link', href: `#${item.path}`, 'data-path': item.path }, icon(item.icon), item.label),
  );
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navigation principale' }, ...links);

  const profileBadge = h('span', { class: 'badge badge--info', 'data-role': 'current-profile' });
  bind(
    profileBadge,
    store,
    (s) => s.profile,
    (p) => profileLabel(p),
  );

  const header = h(
    'header',
    { class: 'app-header' },
    h('a', { class: 'brand', href: '#/' }, 'ProjetFlow'),
    nav,
    h(
      'div',
      { class: 'app-header__actions' },
      profileBadge,
      button({ label: 'Profil', icon: 'profil', onClick: onOpenProfile, attrs: { 'data-action': 'open-profile' } }),
    ),
  );

  outlet.classList.add('app-main');
  outlet.id = 'contenu';
  outlet.tabIndex = -1;

  const markActive = (route) =>
    links.forEach((a) =>
      a.getAttribute('data-path') === route.location ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    );
  router.onChange(markActive);

  const element = h(
    'div',
    { class: 'app-shell' },
    h('a', { class: 'skip-link', href: '#contenu' }, 'Aller au contenu'),
    header,
    outlet,
    toastHost(notifier),
  );
  return { element };
}
