import { optionsOf } from '../../modules/settings/custom-field-rules.js';
import { h, uniqueId } from '../../core/dom.js';
import { button } from './button.js';
import { PRIORITIES, STATUSES, parseAmount } from '../../modules/projects/project-model.js';
import { SORT_KEYS } from '../../modules/projects/project-filters.js';

const group = (legend, name, items, checked = []) =>
  h(
    'fieldset',
    { class: 'filters__group' },
    h('legend', {}, legend),
    ...items.map((item) => {
      const id = uniqueId(`flt-${name}`);
      return h(
        'div',
        { class: 'choice' },
        h('input', { type: 'checkbox', id, name, value: item.code, checked: checked.includes(item.code) }),
        h('label', { for: id }, item.label),
      );
    }),
  );

const labelled = (label, control, id) => h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), control);

/**
 * Filtres et recherche. Appelle `onChange({ criteria, sort })` à chaque modification (recherche différée).
 * @param {{ criteria?: object, sort?: object, resources: { id: string, displayName: string }[], onChange: Function, debounceMs?: number }} options
 */
export function projectFilters({
  criteria = {},
  sort = { key: 'name', direction: 'asc' },
  resources,
  customFields = [],
  valueLists = [],
  onChange,
  debounceMs = 250,
}) {
  const filterable = customFields.filter((f) => f.filterable && ['list', 'boolean', 'text', 'number'].includes(f.type));
  const ids = Object.fromEntries(
    ['text', 'managerId', 'dateFrom', 'dateTo', 'budgetMin', 'budgetMax', 'sortKey', 'sortDir'].map((k) => [k, uniqueId(`flt-${k}`)]),
  );
  const checks = (name, scope) => [...scope.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
  let timer = null;

  const read = () => {
    const money = (name) => {
      const value = form.elements[name].value.trim();
      const cents = value === '' ? undefined : parseAmount(value);
      return Number.isNaN(cents) ? undefined : cents;
    };
    const value = (name) => form.elements[name].value || undefined;
    const next = {
      text: form.elements.text.value.trim() || undefined,
      statuses: checks('statuses', form),
      priorities: checks('priorities', form),
      managerId: value('managerId'),
      dateFrom: value('dateFrom'),
      dateTo: value('dateTo'),
      budgetMin: money('budgetMin'),
      budgetMax: money('budgetMax'),
      late: form.elements.late.checked || undefined,
      atRisk: form.elements.atRisk.checked || undefined,
      includeArchived: form.elements.includeArchived.checked || undefined,
      custom: customCriteria(),
    };
    return { criteria: next, sort: { key: form.elements.sortKey.value, direction: form.elements.sortDir.value } };
  };
  const customCriteria = () => {
    const out = {};
    for (const f of filterable) {
      const raw = form.elements[`custom.${f.key}`]?.value ?? '';
      if (raw === '') continue;
      out[f.key] = f.type === 'number' ? Number(raw) : f.type === 'boolean' ? raw === 'true' : raw;
    }
    return Object.keys(out).length ? out : undefined;
  };
  const customControl = (f) => {
    const id = uniqueId('flt-custom');
    const current = criteria.custom?.[f.key];
    const options =
      f.type === 'boolean'
        ? [
            { code: 'true', label: 'Oui' },
            { code: 'false', label: 'Non' },
          ]
        : f.type === 'list'
          ? optionsOf(f, valueLists)
          : null;
    return labelled(
      f.label,
      options
        ? h(
            'select',
            { class: 'input', id, name: `custom.${f.key}` },
            h('option', { value: '' }, 'Tous'),
            ...options.map((o) => h('option', { value: o.code, selected: String(current) === o.code }, o.label)),
          )
        : h('input', {
            class: 'input',
            id,
            name: `custom.${f.key}`,
            type: f.type === 'number' ? 'number' : 'search',
            value: current ?? '',
            autocomplete: 'off',
          }),
      id,
    );
  };
  const emit = () => onChange(read());

  const form = h(
    'form',
    { class: 'filters', role: 'search', 'aria-label': 'Recherche et filtres des projets', onSubmit: (e) => e.preventDefault() },
    h(
      'div',
      { class: 'filters__main' },
      labelled(
        'Rechercher (nom, code, description)',
        h('input', {
          class: 'input',
          id: ids.text,
          name: 'text',
          type: 'search',
          value: criteria.text ?? '',
          autocomplete: 'off',
          onInput: () => {
            clearTimeout(timer);
            timer = setTimeout(emit, debounceMs);
          },
        }),
        ids.text,
      ),
      labelled(
        'Chef de projet',
        h(
          'select',
          { class: 'input', id: ids.managerId, name: 'managerId', onChange: emit },
          h('option', { value: '' }, 'Tous'),
          ...resources.map((r) => h('option', { value: r.id, selected: r.id === criteria.managerId }, r.displayName)),
        ),
        ids.managerId,
      ),
      labelled(
        'Trier par',
        h(
          'select',
          { class: 'input', id: ids.sortKey, name: 'sortKey', onChange: emit },
          ...SORT_KEYS.map((k) => h('option', { value: k.key, selected: k.key === sort.key }, k.label)),
        ),
        ids.sortKey,
      ),
      labelled(
        'Ordre',
        h(
          'select',
          { class: 'input', id: ids.sortDir, name: 'sortDir', onChange: emit },
          h('option', { value: 'asc', selected: sort.direction !== 'desc' }, 'Croissant'),
          h('option', { value: 'desc', selected: sort.direction === 'desc' }, 'Décroissant'),
        ),
        ids.sortDir,
      ),
    ),
    h(
      'details',
      { class: 'filters__more' },
      h('summary', {}, 'Plus de filtres'),
      h(
        'div',
        { class: 'filters__grid', onChange: emit },
        group('Statut', 'statuses', STATUSES, criteria.statuses),
        group('Priorité', 'priorities', PRIORITIES, criteria.priorities),
        ...filterable.map(customControl),
        h(
          'fieldset',
          { class: 'filters__group' },
          h('legend', {}, 'Période prévue'),
          labelled(
            'Du',
            h('input', { class: 'input', id: ids.dateFrom, name: 'dateFrom', type: 'date', value: criteria.dateFrom ?? '' }),
            ids.dateFrom,
          ),
          labelled(
            'Au',
            h('input', { class: 'input', id: ids.dateTo, name: 'dateTo', type: 'date', value: criteria.dateTo ?? '' }),
            ids.dateTo,
          ),
        ),
        h(
          'fieldset',
          { class: 'filters__group' },
          h('legend', {}, 'Budget prévu (montant)'),
          labelled(
            'Minimum',
            h('input', { class: 'input', id: ids.budgetMin, name: 'budgetMin', inputmode: 'decimal', placeholder: 'ex. 10000' }),
            ids.budgetMin,
          ),
          labelled(
            'Maximum',
            h('input', { class: 'input', id: ids.budgetMax, name: 'budgetMax', inputmode: 'decimal', placeholder: 'ex. 50000' }),
            ids.budgetMax,
          ),
        ),
        h(
          'fieldset',
          { class: 'filters__group' },
          h('legend', {}, 'Affichage'),
          ...[
            ['late', 'En retard seulement', criteria.late],
            ['atRisk', 'À risque seulement', criteria.atRisk],
            ['includeArchived', 'Inclure les projets archivés', criteria.includeArchived],
          ].map(([name, label, on]) => {
            const id = uniqueId(`flt-${name}`);
            return h(
              'div',
              { class: 'choice' },
              h('input', { type: 'checkbox', id, name, checked: Boolean(on) }),
              h('label', { for: id }, label),
            );
          }),
        ),
      ),
    ),
    h(
      'div',
      { class: 'filters__actions' },
      button({
        label: 'Réinitialiser',
        variant: 'ghost',
        onClick: () => {
          form.reset();
          onChange({ criteria: {}, sort: { key: 'name', direction: 'asc' } });
        },
        attrs: { 'data-action': 'reset-filters' },
      }),
    ),
  );
  /** Synchronise les listes de tri quand l'utilisateur trie depuis un en-tête de colonne. */
  form.setSort = ({ key, direction }) => {
    form.elements.sortKey.value = key;
    form.elements.sortDir.value = direction;
  };
  return form;
}
