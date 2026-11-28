import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from './button.js';
import { modal } from './modal.js';

const arrow = (before, after) =>
  `${before === undefined ? '—' : JSON.stringify(before)} → ${after === undefined ? '—' : JSON.stringify(after)}`;

/** Panneau « Aperçu des modifications » : écarts champ par champ, par section, cycle de vie, avertissements. */
export function previewPanel(preview = {}) {
  const changes = preview.changes ?? [];
  const sections = preview.sections ?? [];
  const lc = preview.lifecycle;
  const lcLines = lc
    ? [
        ['Statuts ajoutés', lc.statusesAdded],
        ['Statuts retirés', lc.statusesRemoved],
        ['Transitions ajoutées', lc.transitionsAdded],
        ['Transitions retirées', lc.transitionsRemoved],
        ['Transitions modifiées', lc.transitionsChanged],
      ].filter(([, list]) => list.length)
    : [];
  const empty = !changes.length && !sections.length && !lcLines.length;
  return h(
    'section',
    { class: 'preview stack', 'aria-label': 'Aperçu des modifications', 'data-role': 'preview', 'aria-live': 'polite' },
    h('h3', {}, 'Aperçu des modifications'),
    empty ? h('p', {}, 'Aucune modification à appliquer.') : null,
    changes.length ? h('ul', {}, ...changes.map((c) => h('li', {}, h('strong', {}, `${c.path} : `), arrow(c.before, c.after)))) : null,
    sections.length
      ? h(
          'ul',
          {},
          ...sections.map((s) => h('li', {}, `${s.section} : ${s.added} ajouté(s), ${s.removed} retiré(s), ${s.changed} modifié(s)`)),
        )
      : null,
    lcLines.length ? h('ul', {}, ...lcLines.map(([label, list]) => h('li', {}, h('strong', {}, `${label} : `), list.join(', ')))) : null,
    ...(preview.warnings ?? []).map((w) => h('p', { class: 'form-warning', role: 'note' }, h('strong', {}, 'Attention : '), w)),
  );
}

/**
 * Formulaire de paramétrage en DEUX temps : « Prévisualiser » (aucune écriture) puis « Confirmer et appliquer ».
 * @param {{ label: string, fields: Node[], collect: (form: HTMLFormElement) => object,
 *   run: (input: object, options: { dryRun: boolean }) => Promise<{ status: string, preview?: object }>,
 *   notify: (level: string, message: string) => void, success: string, onApplied?: () => Promise<void>|void, submitLabel?: string }} options
 */
export function settingsForm({ label, fields, collect, run, notify, success, onApplied, submitLabel = 'Prévisualiser' }) {
  const panel = h('div', { class: 'stack', 'data-role': 'preview-host' });
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const showError = (e) => {
    error.textContent = toUserMessage(e);
    error.hidden = false;
  };
  async function apply() {
    error.hidden = true;
    try {
      await run(collect(form), { dryRun: false });
      replace(panel);
      notify('success', success);
      await onApplied?.();
    } catch (e) {
      showError(e);
    }
  }
  async function preview() {
    error.hidden = true;
    try {
      const { status, preview: result } = await run(collect(form), { dryRun: true });
      replace(
        panel,
        previewPanel(result),
        status === 'unchanged'
          ? null
          : h(
              'div',
              { class: 'toolbar' },
              button({ label: 'Confirmer et appliquer', variant: 'primary', onClick: apply, attrs: { 'data-action': 'confirm-apply' } }),
              button({ label: 'Annuler', variant: 'ghost', onClick: () => replace(panel) }),
            ),
      );
    } catch (e) {
      replace(panel);
      showError(e);
    }
  }
  const form = h(
    'form',
    { class: 'stack', novalidate: true, 'aria-label': label, onSubmit: (e) => (e.preventDefault(), preview()) },
    ...fields,
    error,
    h('div', { class: 'toolbar' }, button({ label: submitLabel, variant: 'primary', type: 'submit', attrs: { 'data-action': 'preview' } })),
    panel,
  );
  return form;
}

/**
 * Fenêtre « aperçu puis confirmation » pour une action ponctuelle (restauration, import, réinitialisation, module…).
 * `load()` calcule l'aperçu sans rien écrire ; `apply()` l'applique.
 */
export async function previewDialog({
  title,
  load,
  apply,
  confirmLabel = 'Confirmer et appliquer',
  danger = false,
  notify,
  success,
  onApplied,
}) {
  let result;
  try {
    result = await load();
  } catch (e) {
    notify('error', toUserMessage(e));
    return;
  }
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const confirm = button({
    label: confirmLabel,
    variant: danger ? 'danger' : 'primary',
    attrs: { 'data-action': 'confirm-apply' },
    onClick: async () => {
      confirm.disabled = true;
      try {
        await apply();
        dialog.close();
        notify('success', success);
        await onApplied?.();
      } catch (e) {
        error.textContent = toUserMessage(e);
        error.hidden = false;
        confirm.disabled = false;
      }
    },
  });
  const dialog = modal({
    title,
    children: [
      h(
        'div',
        { class: 'stack' },
        previewPanel(result.preview),
        error,
        h(
          'div',
          { class: 'modal__actions' },
          button({ label: 'Annuler', variant: 'ghost', onClick: () => dialog.close(), attrs: { 'data-action': 'cancel' } }),
          result.status === 'unchanged' ? null : confirm,
        ),
      ),
    ],
  });
  dialog.open();
}

/** Lit les champs nommés d'un formulaire (cases à cocher → booléens). */
export const readForm = (form) =>
  Object.fromEntries([...form.elements].filter((el) => el.name).map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]));
