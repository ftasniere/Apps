import { h, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from './button.js';

/**
 * Sélection du dossier OneDrive (Administrateur). Le sélecteur natif doit être ouvert depuis un clic.
 * @param {{ supported: boolean, onPick: (options: { subfolder?: string }) => Promise<void> }} options
 */
export function oneDriveFolderPicker({ supported, onPick }) {
  const id = uniqueId('subfolder');
  const status = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const checkbox = h('input', { type: 'checkbox', id: `${id}-use`, name: 'useSubfolder' });
  const nameInput = h('input', {
    class: 'input',
    id: `${id}-name`,
    name: 'subfolder',
    value: 'ProjetFlow',
    'aria-label': 'Nom du sous-dossier de données',
    disabled: true,
  });
  checkbox.addEventListener('change', () => (nameInput.disabled = !checkbox.checked));

  const pick = button({
    label: 'Choisir le dossier OneDrive…',
    variant: 'primary',
    icon: 'nuage',
    disabled: !supported,
    attrs: { 'data-action': 'pick-folder' },
    onClick: async () => {
      status.hidden = true;
      pick.disabled = true;
      try {
        await onPick({ subfolder: checkbox.checked ? nameInput.value.trim() || 'ProjetFlow' : undefined });
      } catch (error) {
        if (error?.code !== 'E_FS_CANCELLED') {
          status.textContent = toUserMessage(error);
          status.hidden = false;
        }
      } finally {
        pick.disabled = !supported;
      }
    },
  });

  return h(
    'div',
    { class: 'stack' },
    h(
      'p',
      {},
      'Choisissez le dossier synchronisé par OneDrive qui contient (ou contiendra) les fichiers de données. Un sous-dossier dédié est recommandé, par exemple « OneDrive\\ProjetFlow ».',
    ),
    h(
      'div',
      { class: 'choice' },
      checkbox,
      h('label', { for: `${id}-use` }, 'Créer un sous-dossier de données dans le dossier choisi'),
      h('span', {}),
      nameInput,
    ),
    pick,
    status,
  );
}
