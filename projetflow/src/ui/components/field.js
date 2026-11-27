import { h, uniqueId } from '../../core/dom.js';

/**
 * Champ de formulaire accessible : libellé, aide et erreur reliés par ARIA.
 * @param {{ label: string, name: string, type?: string, value?: string, hint?: string,
 *   error?: string, required?: boolean, autocomplete?: string }} options
 */
export function field({ label, name, type = 'text', value = '', hint, error, required = false, autocomplete }) {
  const id = uniqueId('field');
  const hintId = hint ? `${id}-hint` : null;
  const errorId = error ? `${id}-error` : null;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || null;

  return h(
    'div',
    { class: `field${error ? ' has-error' : ''}` },
    h('label', { class: 'field__label', for: id }, label, required ? h('span', { 'aria-hidden': 'true' }, ' *') : null),
    h('input', {
      class: 'input',
      id,
      name,
      type,
      value,
      required,
      autocomplete,
      'aria-describedby': describedBy,
      'aria-invalid': error ? 'true' : null,
    }),
    hint ? h('p', { class: 'field__hint', id: hintId }, hint) : null,
    error ? h('p', { class: 'field__error', id: errorId }, error) : null,
  );
}
