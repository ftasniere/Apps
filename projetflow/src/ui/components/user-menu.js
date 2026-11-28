import { h } from '../../core/dom.js';
import { icon } from '../icons/icons.js';
import { PROFILES } from '../../security/roles.js';

/**
 * Menu Profil (motif « menu button » ARIA) : choix du profil, mot de passe, déconnexion.
 * Clavier : flèches haut/bas, Début/Fin, Échap (ferme et rend le focus), Tab (ferme).
 * @param {{ state: { profile: string, user: object|null }, actions: object, onClose: (refocus: boolean) => void }} options
 */
export function userMenu({ state, actions, onClose }) {
  const items = [];
  const item = (role, label, extra, onActivate, checked) => {
    const el = h(
      'button',
      {
        type: 'button',
        role,
        class: 'menu__item',
        tabindex: '-1',
        'aria-checked': checked === undefined ? null : String(checked),
        ...extra,
        onClick: () => {
          onClose(false);
          onActivate();
        },
      },
      label,
    );
    items.push(el);
    return el;
  };

  const profileItems = PROFILES.map((p) =>
    item('menuitemradio', p.label, { 'data-profile': p.id }, () => actions.selectProfile(p.id), p.id === state.profile),
  );
  const accountItems = state.user
    ? [
        h('hr', { class: 'menu__separator', role: 'separator' }),
        item('menuitem', 'Changer mon mot de passe', { 'data-action': 'change-password' }, () => actions.changePassword()),
        item('menuitem', 'Se déconnecter', { 'data-action': 'logout' }, () => actions.logout()),
      ]
    : [];

  const menu = h(
    'div',
    { class: 'menu', role: 'menu', 'aria-label': 'Profil', onKeydown: onKey },
    state.user ? h('p', { class: 'menu__header', role: 'presentation' }, icon('profil'), ` Connecté : ${state.user.displayName}`) : null,
    ...profileItems,
    ...accountItems,
  );

  function focusAt(index) {
    const target = items[(index + items.length) % items.length];
    items.forEach((el) => (el.tabIndex = el === target ? 0 : -1));
    target.focus();
  }

  function onKey(event) {
    const current = items.indexOf(document.activeElement);
    const move = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: items.length - 1 }[event.key];
    if (move !== undefined) {
      event.preventDefault();
      focusAt(move);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose(true);
    } else if (event.key === 'Tab') {
      onClose(false);
    }
  }

  return {
    element: menu,
    focusInitial: () =>
      focusAt(
        Math.max(
          0,
          items.findIndex((el) => el.getAttribute('aria-checked') === 'true'),
        ),
      ),
  };
}
