import { h, bind } from '../../core/dom.js';
import { button } from './button.js';
import { userMenu } from './user-menu.js';
import { profileLabel } from '../../security/roles.js';

/**
 * Bouton « Profil » de l'en-tête : affiche le profil courant et ouvre le menu Profil.
 * @param {{ store: object, actions: { selectProfile: Function, logout: Function, changePassword: Function } }} options
 */
export function profileButton({ store, actions }) {
  const badge = h('span', { class: 'badge badge--info', 'data-role': 'current-profile' });
  bind(
    badge,
    store,
    (s) => s.profile,
    (p) => profileLabel(p),
  );

  const trigger = button({
    label: 'Profil',
    icon: 'profil',
    onClick: () => (menu ? close(true) : open()),
    attrs: { 'data-action': 'open-profile', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
  });
  const wrapper = h('div', { class: 'profile' }, badge, trigger);
  let menu = null;

  const onOutside = (event) => {
    if (!wrapper.contains(event.target)) close(false);
  };

  function open() {
    menu = userMenu({ state: store.getState(), actions, onClose: close });
    wrapper.append(menu.element);
    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('click', onOutside, true);
    menu.focusInitial();
  }

  function close(refocus) {
    if (!menu) return;
    menu.element.remove();
    menu = null;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onOutside, true);
    if (refocus) trigger.focus();
  }

  // Un changement de profil (connexion, expiration…) referme le menu pour éviter un contenu périmé.
  store.subscribe((state, prev) => {
    if (state.profile !== prev.profile) close(false);
  });

  return wrapper;
}
