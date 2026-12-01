import { h } from '../../core/dom.js';
import { AppError } from '../../core/errors.js';
import { ROLES_LIMIT_NOTICE } from '../../security/notice.js';
import { button } from './button.js';
import { field } from './field.js';
import { modal } from './modal.js';
import { formModal } from './login-modal.js';

const mismatch = () => new AppError('E_VALIDATION', 'Les mots de passe ne correspondent pas.');

/** Première configuration : création du premier compte Administrateur. */
export function openBootstrapModal({ onSubmit }) {
  return formModal({
    title: 'Première configuration : créer l’administrateur',
    intro: `Aucun administrateur n’existe encore. Créez le premier compte ; il vous permettra de créer les autres. ${ROLES_LIMIT_NOTICE}`,
    submitLabel: 'Créer le compte',
    passwordNames: ['password', 'confirm'],
    fields: [
      field({
        label: 'Identifiant',
        name: 'login',
        autocomplete: 'username',
        required: true,
        hint: '3 à 64 caractères : lettres, chiffres, point, tiret.',
      }),
      field({ label: 'Nom affiché', name: 'displayName', autocomplete: 'name', required: true }),
      field({
        label: 'Mot de passe',
        name: 'password',
        type: 'password',
        autocomplete: 'new-password',
        required: true,
        hint: '12 caractères minimum.',
      }),
      field({ label: 'Confirmer le mot de passe', name: 'confirm', type: 'password', autocomplete: 'new-password', required: true }),
    ],
    onSubmit: ({ login, displayName, password, confirm }) => {
      if (password !== confirm) throw mismatch();
      return onSubmit({ login, displayName, password });
    },
  });
}

/** Changement de mot de passe ; `forced` : étape obligatoire (non fermable). */
export function openChangePasswordModal({ forced = false, onSubmit }) {
  return formModal({
    title: 'Nouveau mot de passe',
    intro: forced ? 'Votre mot de passe est temporaire : choisissez-en un nouveau pour continuer.' : undefined,
    submitLabel: 'Enregistrer',
    dismissible: !forced,
    passwordNames: ['current', 'next', 'confirm'],
    fields: [
      field({ label: 'Mot de passe actuel', name: 'current', type: 'password', autocomplete: 'current-password', required: true }),
      field({
        label: 'Nouveau mot de passe',
        name: 'next',
        type: 'password',
        autocomplete: 'new-password',
        required: true,
        hint: '12 caractères minimum.',
      }),
      field({
        label: 'Confirmer le nouveau mot de passe',
        name: 'confirm',
        type: 'password',
        autocomplete: 'new-password',
        required: true,
      }),
    ],
    onSubmit: ({ current, next, confirm }) => {
      if (next !== confirm) throw mismatch();
      return onSubmit({ current, next });
    },
  });
}

/** Affiche une seule fois un mot de passe temporaire (jamais conservé ensuite). */
export function openTemporaryPasswordModal({ login, password }) {
  const dialog = modal({
    title: 'Mot de passe temporaire',
    children: [
      h(
        'p',
        {},
        `Transmettez ce mot de passe à « ${login} » par un canal sûr. Il ne sera plus affiché et expire sous 24 heures ; le changement est obligatoire à la première connexion.`,
      ),
      h('p', {}, h('code', { class: 'secret' }, password)),
      h(
        'div',
        { class: 'modal__actions' },
        button({
          label: 'J’ai noté le mot de passe',
          variant: 'primary',
          attrs: { 'data-action': 'close' },
          onClick: () => dialog.close(),
        }),
      ),
    ],
  });
  dialog.open();
  return dialog;
}
