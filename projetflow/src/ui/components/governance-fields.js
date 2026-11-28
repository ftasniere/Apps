import { h, uniqueId } from '../../core/dom.js';
import { field } from './field.js';
import { formModal } from './login-modal.js';

/** Champs de formulaire de la gouvernance (libellés reliés par ARIA, comme `field`). */
export function selectField({ label, name, options, value, empty, required = false }) {
  const id = uniqueId('gf');
  return h(
    'div',
    { class: 'field' },
    h('label', { class: 'field__label', for: id }, label, required ? h('span', { 'aria-hidden': 'true' }, ' *') : null),
    h(
      'select',
      { class: 'input', id, name, required },
      ...(empty ? [h('option', { value: '' }, empty)] : []),
      ...options.map((o) => h('option', { value: String(o.value), selected: String(o.value) === String(value ?? '') }, o.label)),
    ),
  );
}

export function textareaField({ label, name, value = '', rows = 3, hint }) {
  const id = uniqueId('gf');
  const hintId = hint ? `${id}-hint` : null;
  return h(
    'div',
    { class: 'field' },
    h('label', { class: 'field__label', for: id }, label),
    h('textarea', { class: 'input', id, name, rows, 'aria-describedby': hintId }, value),
    hint ? h('p', { class: 'field__hint', id: hintId }, hint) : null,
  );
}

export const resourceOptions = (resources) => resources.map((r) => ({ value: r.id, label: r.displayName }));
export const optional = (v) => (v === '' || v === undefined ? undefined : v);
export const intOrUndefined = (v) => (v === '' || v === undefined ? undefined : Number(v));
export const lines = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean);

/** Modale de formulaire : `onSubmit(values)` appelle le service, ses erreurs s'affichent dans la fenêtre. */
export const governanceForm = ({ title, submitLabel, intro, fields, onSubmit }) =>
  formModal({ title, intro, submitLabel, passwordNames: [], fields, onSubmit });

export { field };

/** Formulaire d'une action (responsable et échéance obligatoires). */
export function openActionForm({ action, resources, onSubmit, title }) {
  return governanceForm({
    title: title ?? (action ? 'Modifier l’action' : 'Nouvelle action'),
    submitLabel: action ? 'Enregistrer' : 'Ajouter',
    fields: [
      field({ label: 'Action', name: 'title', value: action?.title ?? '', required: true, autocomplete: 'off' }),
      selectField({
        label: 'Responsable',
        name: 'ownerId',
        options: resourceOptions(resources),
        value: action?.ownerId,
        empty: 'Choisir…',
        required: true,
      }),
      field({ label: 'Échéance', name: 'dueDate', type: 'date', value: action?.dueDate ?? '', required: true }),
      selectField({
        label: 'Statut',
        name: 'status',
        value: action?.status ?? 'todo',
        options: [
          { value: 'todo', label: 'À faire' },
          { value: 'in_progress', label: 'En cours' },
          { value: 'done', label: 'Terminée' },
          { value: 'cancelled', label: 'Annulée' },
        ],
      }),
    ],
    onSubmit: (v) => onSubmit({ title: v.title, ownerId: optional(v.ownerId), dueDate: optional(v.dueDate), status: v.status }),
  });
}
