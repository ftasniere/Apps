import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { formatDuration } from '../../core/format.js';
import { profileLabel } from '../../security/roles.js';
import { button } from './button.js';
import { field } from './field.js';
import { modal } from './modal.js';

/**
 * Construit une modale de formulaire : erreur annoncée (role="alert"), soumission asynchrone
 * sans double envoi, champs mot de passe vidés après un échec, focus rendu au champ concerné.
 * @param {{ title: string, intro?: string, fields: Node[], submitLabel: string, onSubmit: (values: Record<string,string>) => Promise<void>, dismissible?: boolean, passwordNames?: string[] }} options
 */
export function formModal({ title, intro, fields, submitLabel, onSubmit, dismissible = true, passwordNames = ['password'] }) {
  const errorBox = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const submitBtn = button({ label: submitLabel, variant: 'primary', type: 'submit' });
  let countdown = null;

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  };

  const form = h(
    'form',
    {
      class: 'stack',
      novalidate: true,
      onSubmit: async (event) => {
        event.preventDefault();
        showError('');
        submitBtn.disabled = true;
        const values = Object.fromEntries(
          [...form.elements].filter((el) => el.name).map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]),
        );
        try {
          await onSubmit(values);
          clearPasswords();
          dialog.close();
        } catch (error) {
          clearPasswords();
          showError(toUserMessage(error));
          const retry = error?.code === 'E_AUTH_LOCKED' ? error.details?.retryAfterMs : 0;
          if (retry) startCountdown(retry);
          else submitBtn.disabled = false;
          form.querySelector(`[name="${passwordNames[0]}"]`)?.focus();
        }
      },
    },
    intro ? h('p', {}, intro) : null,
    ...fields,
    errorBox,
    h('div', { class: 'modal__actions' }, submitBtn),
  );

  function clearPasswords() {
    for (const name of passwordNames) if (form.elements[name]) form.elements[name].value = '';
  }

  function startCountdown(ms) {
    const until = Date.now() + ms;
    const tick = () => {
      const left = until - Date.now();
      if (left <= 0) {
        clearInterval(countdown);
        submitBtn.disabled = false;
        showError('');
        return;
      }
      showError(`Trop de tentatives. Réessayez dans ${formatDuration(left)}.`);
    };
    clearInterval(countdown);
    countdown = setInterval(tick, 1000);
    countdown.unref?.();
  }

  const dialog = modal({ title, children: [form], dismissible, onClose: () => clearInterval(countdown) });
  dialog.open();
  form.querySelector('input')?.focus();
  return dialog;
}

/** Connexion Gestionnaire / Administrateur. */
export function openLoginModal({ roleId, onSubmit }) {
  return formModal({
    title: `Connexion – ${profileLabel(roleId)}`,
    submitLabel: 'Se connecter',
    fields: [
      field({ label: 'Identifiant', name: 'login', autocomplete: 'username', required: true }),
      field({ label: 'Mot de passe', name: 'password', type: 'password', autocomplete: 'current-password', required: true }),
    ],
    onSubmit: ({ login, password }) => onSubmit({ login, password }),
  });
}
