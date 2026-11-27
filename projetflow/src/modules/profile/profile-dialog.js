import { h, uniqueId } from '../../core/dom.js';
import { modal } from '../../ui/components/modal.js';
import { button } from '../../ui/components/button.js';
import { icon } from '../../ui/icons/icons.js';
import { PROFILES } from '../../core/profiles.js';

/**
 * Sélecteur de profil. Lot initial : seul « Utilisateur » est sélectionnable ;
 * les profils protégés sont affichés mais désactivés (authentification à venir).
 */
export function openProfileDialog({ store }) {
  const current = store.getState().profile;
  const name = uniqueId('profile');

  const options = PROFILES.map((p) => {
    const id = `${name}-${p.id}`;
    const locked = p.requiresAuth;
    return h(
      'div',
      { class: 'choice' },
      h('input', {
        type: 'radio',
        name,
        id,
        value: p.id,
        checked: p.id === current,
        disabled: locked,
        onChange: () => store.setState({ profile: p.id }),
      }),
      h('label', { for: id }, locked ? icon('cadenas') : icon('profil'), p.label),
      locked ? h('span', { class: 'field__hint' }, 'Identifiant et mot de passe requis (bientôt disponible).') : null,
    );
  });

  const dialog = modal({
    title: 'Choisir un profil',
    children: [
      h('fieldset', { class: 'stack' }, h('legend', { class: 'sr-only' }, 'Profil'), ...options),
      h('div', { class: 'modal__actions' }, button({ label: 'Fermer', variant: 'primary', onClick: () => dialog.close() })),
    ],
  });
  dialog.open();
  return dialog;
}
