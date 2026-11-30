/**
 * Menu principal groupé (Pilotage, Collaboration, Paramétrage). Toutes les entrées restent dans le DOM : celles que le profil ne peut
 * pas ouvrir (droit absent, module désactivé) sont MASQUÉES (confort : la protection réelle est dans les gardes de route et les
 * services). Sur petit écran, un bouton « Menu » (aria-expanded) ouvre et ferme la liste ; Échap la ferme et rend le focus.
 */
import { h, uniqueId } from '../../core/dom.js';
import { activeItem, groupMenu, isVisible } from '../../core/navigation.js';
import { icon } from '../icons/icons.js';

export function mainMenu({ items, can, moduleEnabled = () => true }) {
  const panelId = uniqueId('menu-panel');
  const linkOf = (item) => h('a', { class: 'nav__link', href: `#${item.path}`, 'data-path': item.path }, icon(item.icon), item.label);
  const entries = items.map((item) => ({ item, link: linkOf(item) }));
  const byPath = new Map(entries.map((e) => [e.item.path, e]));
  const { top, groups } = groupMenu(items);

  const groupEls = groups.map((g) => {
    const labelId = uniqueId('nav-group');
    const list = h('div', { class: 'nav__links' }, ...g.items.map((i) => byPath.get(i.path).link));
    const el = h(
      'div',
      { class: 'nav__group', role: 'group', 'aria-labelledby': labelId },
      h('span', { class: 'nav__group-label', id: labelId }, g.label),
      list,
    );
    return { el, items: g.items };
  });
  const panel = h('div', { class: 'nav__panel', id: panelId }, ...top.map((i) => byPath.get(i.path).link), ...groupEls.map((g) => g.el));
  const toggle = h(
    'button',
    {
      type: 'button',
      class: 'btn btn--secondary nav__toggle',
      'aria-expanded': 'false',
      'aria-controls': panelId,
      onClick: () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'),
    },
    icon('menu'),
    h('span', { class: 'btn__label' }, 'Menu'),
  );
  const element = h(
    'nav',
    {
      class: 'nav',
      'aria-label': 'Navigation principale',
      onKeydown: (e) => e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true' && (setOpen(false), toggle.focus()),
    },
    toggle,
    panel,
  );

  function setOpen(open) {
    toggle.setAttribute('aria-expanded', String(open));
    element.classList.toggle('nav--open', open);
  }

  /** Recalcule la visibilité (profil, modules) ; un groupe sans entrée visible est masqué. */
  function refresh() {
    for (const { item, link } of entries) link.hidden = !isVisible(item, { can, enabled: moduleEnabled });
    for (const g of groupEls) g.el.hidden = g.items.every((i) => byPath.get(i.path).link.hidden);
  }
  function markActive(route) {
    const best = activeItem(items, route.location);
    for (const { item, link } of entries) {
      if (item === best) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    setOpen(false);
  }
  refresh();
  return { element, refresh, markActive, links: entries.map((e) => e.link) };
}
