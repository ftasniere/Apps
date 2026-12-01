import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from './button.js';
import { modal } from './modal.js';

export const CONSENT_TEXT =
  'L’application doit accéder au dossier OneDrive afin de lire et enregistrer les données de gestion de projets. Souhaitez-vous autoriser cet accès ?';

const CHOICES = [
  { id: 'allow', label: 'Autoriser', variant: 'primary', hint: 'Pour cette session du navigateur.' },
  { id: 'once', label: 'Autoriser une seule fois', variant: 'secondary', hint: 'Pour ce chargement seulement.' },
  { id: 'remember', label: 'Mémoriser cette autorisation', variant: 'secondary', hint: 'Ne plus afficher cette fenêtre sur ce poste.' },
  { id: 'deny', label: 'Refuser', variant: 'ghost', hint: 'Continuer en mode local, sans OneDrive.' },
];

/** Fenêtre de consentement explicite. Le clic sur un choix sert de geste utilisateur à la permission du navigateur. */
export function openConnectModal({ onChoice }) {
  const errorBox = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const buttons = CHOICES.map((choice) =>
    button({
      label: choice.label,
      variant: choice.variant,
      attrs: { 'data-choice': choice.id, 'aria-describedby': `consent-hint-${choice.id}` },
      onClick: async () => {
        buttons.forEach((b) => (b.disabled = true));
        errorBox.hidden = true;
        try {
          await onChoice(choice.id);
          dialog.close();
        } catch (error) {
          errorBox.textContent = toUserMessage(error);
          errorBox.hidden = false;
          buttons.forEach((b) => (b.disabled = false));
        }
      },
    }),
  );
  const dialog = modal({
    title: 'Accès aux données OneDrive',
    children: [
      h(
        'div',
        { class: 'stack' },
        h('p', {}, CONSENT_TEXT),
        h(
          'ul',
          { class: 'consent-hints' },
          ...CHOICES.map((c) => h('li', { id: `consent-hint-${c.id}` }, h('strong', {}, c.label), ` : ${c.hint}`)),
        ),
        errorBox,
        h('div', { class: 'modal__actions consent-actions' }, ...buttons),
      ),
    ],
  });
  dialog.open();
  buttons[0].focus();
  return dialog;
}
