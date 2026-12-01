/** Fenêtre de génération : choix du mode de livraison, génération dans le navigateur, résultat (fichier, emplacement, avertissements). */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from './alert.js';
import { button } from './button.js';
import { modal } from './modal.js';

const sizeText = (n) =>
  n < 1024 * 1024 ? `${(n / 1024).toFixed(1).replace('.', ',')} Ko` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;

/**
 * @param {{ presentations: object, options: object, canSaveToOneDrive: boolean, summary: string, onDone?: (result: object) => void }} config
 */
export function openGenerationModal({ presentations, options, canSaveToOneDrive, summary, onDone }) {
  const result = h('div', { 'aria-live': 'polite', 'data-role': 'generation-result' });
  const modes = presentations.modes.filter((m) => canSaveToOneDrive || m.code === 'download');
  const radios = modes.map((m, i) =>
    h('label', { class: 'checkbox' }, h('input', { type: 'radio', name: 'mode', value: m.code, checked: i === 0 }), ` ${m.label}`),
  );
  const run = button({
    label: 'Générer la présentation',
    variant: 'primary',
    attrs: { 'data-action': 'run-generation' },
    onClick: async () => {
      const mode = dialog.element.querySelector('input[name="mode"]:checked')?.value ?? 'download';
      run.disabled = true;
      replace(result, h('p', { role: 'status' }, 'Génération en cours dans votre navigateur…'));
      try {
        const out = await presentations.generate({ ...options, mode });
        replace(
          result,
          alert({
            level: 'success',
            message: `Présentation générée : ${out.file.name} (${out.slideCount} diapositive(s), ${sizeText(out.file.size)}).`,
          }),
          out.savedPath ? h('p', {}, `Enregistrée dans le dossier de données : `, h('code', {}, out.savedPath)) : null,
          out.saveError
            ? alert({
                level: 'warning',
                message: `Le fichier a été téléchargé, mais l’enregistrement dans OneDrive a échoué : ${out.saveError}`,
              })
            : null,
          out.hidden.length
            ? h('p', { class: 'muted' }, `${out.hidden.length} section(s) masquée(s) faute de données ou de sélection.`)
            : null,
          h('p', { class: 'muted' }, 'Aucune donnée n’a quitté votre poste ; les données du projet n’ont pas été modifiées.'),
        );
        onDone?.(out);
      } catch (error) {
        replace(result, alert({ level: 'error', message: toUserMessage(error) }));
      } finally {
        run.disabled = false;
      }
    },
  });
  const dialog = modal({
    title: 'Générer la présentation PowerPoint',
    children: [
      h(
        'div',
        { class: 'stack' },
        h('p', {}, summary),
        h('fieldset', { class: 'field' }, h('legend', { class: 'field__label' }, 'Livraison'), ...radios),
        canSaveToOneDrive ? null : h('p', { class: 'muted' }, 'L’enregistrement dans OneDrive n’est pas disponible.'),
        result,
        h(
          'div',
          { class: 'modal__actions' },
          button({ label: 'Fermer', variant: 'ghost', onClick: () => dialog.close(), attrs: { 'data-action': 'cancel' } }),
          run,
        ),
      ),
    ],
  });
  dialog.open();
  return dialog;
}
