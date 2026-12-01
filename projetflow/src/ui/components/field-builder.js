import { h, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from './button.js';
import { modal } from './modal.js';
import { previewPanel } from './settings-form.js';
import { lines } from './governance-fields.js';
import { CORE_FIELDS, ENTITIES, FIELD_TYPES } from '../../modules/settings/custom-field-rules.js';
import { OPERATORS } from '../../modules/settings/conditions.js';

const control = (label, node, hint) => {
  const id = uniqueId('fb');
  node.id = id;
  return h(
    'div',
    { class: 'field' },
    h('label', { class: 'field__label', for: id }, label),
    node,
    hint ? h('p', { class: 'field__hint' }, hint) : null,
  );
};
const select = (name, options, value, attrs = {}) =>
  h(
    'select',
    { class: 'input', name, ...attrs },
    ...options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value ?? '') }, o.label)),
  );
const check = (label, name, checked, hint) => {
  const id = uniqueId('fb');
  return h(
    'div',
    { class: 'field field--check' },
    h('label', { for: id }, h('input', { type: 'checkbox', id, name, checked: Boolean(checked) }), ` ${label}`),
    hint ? h('p', { class: 'field__hint' }, hint) : null,
  );
};

const isSimple = (c) => !c || (typeof c.field === 'string' && !c.all && !c.any);
const valueText = (c) => (Array.isArray(c?.value) ? c.value.join(', ') : (c?.value ?? ''));
const parseValue = (op, raw) => {
  const text = String(raw ?? '').trim();
  if (op === 'in') return lines(text.replaceAll(',', '\n')).map((v) => (Number.isFinite(Number(v)) ? Number(v) : v));
  if (text === 'true' || text === 'false') return text === 'true';
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : text;
};

/** Éditeur d'une condition simple « champ opérateur valeur » (les conditions composées existantes sont conservées telles quelles). */
function conditionEditor({ label, name, initial, fieldOptions }) {
  const complex = !isSimple(initial);
  const field = select(`${name}.field`, [{ value: '', label: '— aucune condition —' }, ...fieldOptions], initial?.field, {
    'aria-label': `${label} : champ`,
  });
  const op = select(
    `${name}.op`,
    OPERATORS.map((o) => ({ value: o.code, label: o.label })),
    initial?.op ?? 'eq',
    { 'aria-label': `${label} : opérateur` },
  );
  const value = h('input', {
    class: 'input',
    name: `${name}.value`,
    value: valueText(initial),
    'aria-label': `${label} : valeur`,
    placeholder: 'valeur (séparées par des virgules pour « fait partie de »)',
  });
  return {
    element: h(
      'fieldset',
      { class: 'field' },
      h('legend', { class: 'field__label' }, label),
      complex
        ? h('p', { class: 'field__hint' }, 'Condition composée : elle est conservée telle quelle.')
        : h('div', { class: 'field-row' }, field, op, value),
    ),
    setFields(options, keep) {
      if (complex) return;
      const current = field.value;
      field.replaceChildren(
        ...[{ value: '', label: '— aucune condition —' }, ...options].map((o) =>
          h('option', { value: o.value, selected: o.value === (keep ? current : '') }, o.label),
        ),
      );
    },
    read() {
      if (complex) return initial;
      if (!field.value) return undefined;
      const unary = OPERATORS.find((o) => o.code === op.value)?.unary;
      return { field: field.value, op: op.value, ...(unary ? {} : { value: parseValue(op.value, value.value) }) };
    },
  };
}

/**
 * Création / modification d'un champ personnalisé.
 * `onSubmit(input)` enregistre ; `onPreview(input)` (facultatif) retourne `{ preview }` sans rien écrire.
 */
export function openFieldBuilder({ field, entity: defaultEntity = 'project', fields = [], valueLists = [], onSubmit, onPreview }) {
  const editing = Boolean(field);
  const form = h('form', { class: 'stack', novalidate: true, 'aria-label': editing ? 'Modifier le champ' : 'Nouveau champ personnalisé' });
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const panel = h('div', { class: 'stack' });

  const entity = select(
    'entity',
    ENTITIES.map((e) => ({ value: e.code, label: e.label })),
    field?.entity ?? defaultEntity,
    { disabled: editing },
  );
  const type = select(
    'type',
    FIELD_TYPES.map((t) => ({ value: t.code, label: t.label })),
    field?.type ?? 'text',
    { disabled: editing },
  );
  const listId = select(
    'listId',
    [{ value: '', label: '— options saisies ci-dessous —' }, ...valueLists.map((l) => ({ value: l.id, label: l.name }))],
    field?.listId,
  );
  const options = h('textarea', { class: 'input', name: 'options', rows: 4 }, (field?.options ?? []).join('\n'));
  const expression = h('input', {
    class: 'input',
    name: 'expression',
    value: field?.expression ?? '',
    placeholder: '[prix] * [quantite]',
    autocomplete: 'off',
  });
  const listBlock = h(
    'div',
    { class: 'stack', 'data-block': 'list' },
    control('Liste de valeurs partagée', listId),
    control('Options (une par ligne)', options),
  );
  const formulaBlock = h(
    'div',
    { class: 'stack', 'data-block': 'formula' },
    control(
      'Formule',
      expression,
      'Références [clé], + - * /, si(cond ; alors ; sinon), somme(), min(), max(), arrondi(). Aucun JavaScript.',
    ),
  );

  const others = () => fields.filter((f) => f.entity === entity.value && f.id !== field?.id);
  const fieldOptions = () => [
    ...(CORE_FIELDS[entity.value] ?? []).map((c) => ({ value: c, label: `${c} (standard)` })),
    ...others().map((f) => ({ value: f.key, label: f.label })),
  ];
  const visible = conditionEditor({
    label: 'Visible seulement si',
    name: 'visibleWhen',
    initial: field?.visibleWhen,
    fieldOptions: fieldOptions(),
  });
  const required = conditionEditor({
    label: 'Obligatoire seulement si',
    name: 'requiredWhen',
    initial: field?.requiredWhen,
    fieldOptions: fieldOptions(),
  });
  const sync = () => {
    listBlock.hidden = type.value !== 'list';
    formulaBlock.hidden = type.value !== 'formula';
  };
  type.addEventListener('change', sync);
  entity.addEventListener('change', () => {
    visible.setFields(fieldOptions(), false);
    required.setFields(fieldOptions(), false);
  });

  const collect = () => {
    const v = Object.fromEntries(
      [...form.elements]
        .filter((el) => el.name && !['visibleWhen', 'requiredWhen'].some((p) => el.name.startsWith(p)))
        .map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]),
    );
    const kind = editing ? field.type : v.type;
    return {
      ...(editing ? {} : { entity: v.entity, key: v.key, type: v.type }),
      label: v.label,
      description: v.description || undefined,
      required: v.required,
      showInList: v.showInList,
      filterable: v.filterable,
      exportable: v.exportable,
      ...(kind === 'list' ? (v.listId ? { listId: v.listId, options: undefined } : { options: lines(v.options), listId: undefined }) : {}),
      ...(kind === 'formula' ? { expression: v.expression } : {}),
      visibleWhen: visible.read() ?? null,
      requiredWhen: required.read() ?? null,
    };
  };
  const fail = (e) => {
    error.textContent = toUserMessage(e);
    error.hidden = false;
  };

  const previewButton = onPreview
    ? button({
        label: 'Prévisualiser',
        attrs: { 'data-action': 'preview' },
        onClick: async () => {
          error.hidden = true;
          try {
            const { preview } = await onPreview(collect());
            panel.replaceChildren(previewPanel(preview));
          } catch (e) {
            fail(e);
          }
        },
      })
    : null;
  const submit = button({ label: editing ? 'Enregistrer' : 'Créer le champ', variant: 'primary', type: 'submit' });

  form.append(
    ...[
      control('Entité', entity, editing ? 'L’entité ne peut plus être modifiée.' : undefined),
      control('Libellé', h('input', { class: 'input', name: 'label', value: field?.label ?? '', required: true, autocomplete: 'off' })),
      control(
        'Clé technique',
        h('input', {
          class: 'input',
          name: 'key',
          value: field?.key ?? '',
          disabled: editing,
          autocomplete: 'off',
          placeholder: 'centre_cout',
        }),
        editing ? 'La clé ne peut plus être modifiée.' : 'Minuscules, chiffres et souligné.',
      ),
      control('Type', type, editing ? 'Le type ne peut plus être modifié.' : undefined),
      listBlock,
      formulaBlock,
      h(
        'fieldset',
        { class: 'field' },
        h('legend', { class: 'field__label' }, 'Règles'),
        check('Obligatoire', 'required', field?.required),
        check('Visible dans les listes', 'showInList', field?.showInList),
        check('Filtrable', 'filterable', field?.filterable),
        check('Exportable', 'exportable', field?.exportable !== false),
      ),
      visible.element,
      required.element,
      error,
      h('div', { class: 'modal__actions' }, previewButton, submit),
      panel,
    ].filter(Boolean),
  );
  sync();

  const dialog = modal({ title: editing ? `Modifier « ${field.label} »` : 'Nouveau champ personnalisé', children: [form] });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.hidden = true;
    submit.disabled = true;
    try {
      await onSubmit(collect());
      dialog.close();
    } catch (e) {
      fail(e);
      submit.disabled = false;
    }
  });
  dialog.open();
  return dialog;
}
