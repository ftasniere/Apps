import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from './button.js';
import { modal } from './modal.js';

const show = (value) => {
  if (value === undefined) return '(supprimé)';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 90 ? `${text.slice(0, 87)}…` : text;
};

/**
 * Résolution d'un conflit : chaque désaccord se tranche explicitement (jamais de choix par défaut).
 * La version non retenue est archivée localement par le moteur avant toute écriture.
 * @param {{ conflict: { domain: string, conflicts: object[] }, onResolve: (choices: Record<string,'mine'|'theirs'>) => Promise<void> }} options
 */
export function openConflictModal({ conflict, onResolve }) {
  const errorBox = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const fail = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = false;
  };
  const run = async (choices) => {
    errorBox.hidden = true;
    try {
      await onResolve(choices);
      dialog.close();
    } catch (error) {
      fail(toUserMessage(error));
    }
  };

  const groups = conflict.conflicts.map((c, index) =>
    h(
      'fieldset',
      { class: 'conflict' },
      h('legend', {}, c.path),
      h(
        'div',
        { class: 'choice' },
        h('input', { type: 'radio', name: `c${index}`, id: `c${index}-mine`, value: 'mine' }),
        h('label', { for: `c${index}-mine` }, `Ma version : ${show(c.mine)}`),
      ),
      h(
        'div',
        { class: 'choice' },
        h('input', { type: 'radio', name: `c${index}`, id: `c${index}-theirs`, value: 'theirs' }),
        h('label', { for: `c${index}-theirs` }, `Version distante : ${show(c.theirs)}`),
      ),
    ),
  );

  const apply = () => {
    const choices = {};
    for (let i = 0; i < conflict.conflicts.length; i += 1) {
      const picked = form.querySelector(`input[name="c${i}"]:checked`);
      if (!picked) return fail('Choisissez une version pour chaque différence.');
      choices[conflict.conflicts[i].path] = picked.value;
    }
    return run(choices);
  };

  const form = h(
    'form',
    {
      class: 'stack',
      novalidate: true,
      onSubmit: (e) => {
        e.preventDefault();
        apply();
      },
    },
    h(
      'p',
      {},
      conflict.conflicts.length
        ? 'Deux postes ont modifié les mêmes données. Indiquez, pour chaque différence, la version à conserver. La version écartée reste archivée sur ce poste.'
        : 'Les modifications ne se recoupent pas : elles peuvent être fusionnées automatiquement.',
    ),
    ...groups,
    errorBox,
    h(
      'div',
      { class: 'modal__actions' },
      conflict.conflicts.length
        ? [
            button({ label: 'Tout garder : ma version', onClick: () => run({ '*': 'mine' }), attrs: { 'data-action': 'all-mine' } }),
            button({
              label: 'Tout garder : version distante',
              onClick: () => run({ '*': 'theirs' }),
              attrs: { 'data-action': 'all-theirs' },
            }),
            button({ label: 'Appliquer mes choix', variant: 'primary', type: 'submit' }),
          ]
        : button({ label: 'Fusionner', variant: 'primary', onClick: () => run({}), attrs: { 'data-action': 'merge' } }),
    ),
  );
  const dialog = modal({ title: `Conflit de synchronisation : ${conflict.domain}`, children: [form] });
  dialog.open();
  return dialog;
}
