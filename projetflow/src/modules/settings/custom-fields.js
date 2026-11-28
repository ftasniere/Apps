import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { badge } from '../../ui/components/badge.js';
import { button } from '../../ui/components/button.js';
import { field } from '../../ui/components/field.js';
import { formModal } from '../../ui/components/login-modal.js';
import { table } from '../../ui/components/table.js';
import { FIELD_TYPES } from './custom-field-service.js';
import { dataError, loadingBlock } from '../../ui/pages/page-helpers.js';

/** Définition des champs personnalisés des projets (Administrateur). Les valeurs se saisissent dans la fiche projet. */
export function createCustomFieldsView({ customFields, notifier, router }) {
  return function render() {
    const host = h('div', {}, loadingBlock());
    const root = h(
      'div',
      { class: 'stack' },
      h('h1', {}, 'Champs personnalisés'),
      h(
        'p',
        {},
        'Ces champs s’ajoutent automatiquement au formulaire et à la fiche de chaque projet. La clé et le type ne peuvent plus être modifiés après la création ; un champ inutile se désactive (les valeurs déjà saisies sont conservées).',
      ),
    );

    const run = (task) => async () => {
      try {
        await task();
      } catch (error) {
        notifier.notify({ level: 'error', message: toUserMessage(error) });
      }
      await refresh();
    };

    const typeLabel = (code) => FIELD_TYPES.find((t) => t.code === code)?.label ?? code;
    const openCreate = () =>
      formModal({
        title: 'Nouveau champ personnalisé',
        submitLabel: 'Créer',
        passwordNames: [],
        fields: [
          field({ label: 'Libellé', name: 'label', required: true, autocomplete: 'off' }),
          field({
            label: 'Clé technique',
            name: 'key',
            required: true,
            autocomplete: 'off',
            hint: 'Minuscules, chiffres et souligné, ex. centre_cout.',
          }),
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label', for: 'cf-type' }, 'Type'),
            h(
              'select',
              { class: 'input', id: 'cf-type', name: 'type' },
              ...FIELD_TYPES.map((t) => h('option', { value: t.code }, t.label)),
            ),
          ),
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label', for: 'cf-options' }, 'Options (type « Liste de choix »)'),
            h('textarea', { class: 'input', id: 'cf-options', name: 'options', rows: 3 }),
            h('p', { class: 'field__hint' }, 'Une option par ligne.'),
          ),
          h(
            'div',
            { class: 'choice' },
            h('input', { type: 'checkbox', id: 'cf-required', name: 'required' }),
            h('label', { for: 'cf-required' }, 'Champ obligatoire'),
          ),
        ],
        onSubmit: async ({ label, key, type, options, required }) => {
          await customFields.create({
            label,
            key,
            type,
            required,
            options: options
              .split('\n')
              .map((o) => o.trim())
              .filter(Boolean),
          });
          notifier.notify({ level: 'success', message: 'Champ personnalisé créé.' });
          setTimeout(refresh, 0);
        },
      });
    const openRename = (def) =>
      formModal({
        title: `Renommer « ${def.label} »`,
        submitLabel: 'Enregistrer',
        passwordNames: [],
        fields: [field({ label: 'Libellé', name: 'label', value: def.label, required: true, autocomplete: 'off' })],
        onSubmit: async ({ label }) => {
          await customFields.update(def.id, { label });
          setTimeout(refresh, 0);
        },
      });

    async function refresh() {
      try {
        const defs = await customFields.list();
        host.replaceChildren(
          table({
            caption: 'Champs personnalisés des projets',
            emptyText: 'Aucun champ personnalisé défini.',
            columns: [
              { key: 'label', label: 'Libellé' },
              { key: 'key', label: 'Clé' },
              { key: 'type', label: 'Type', render: (d) => typeLabel(d.type) },
              { key: 'required', label: 'Obligatoire', render: (d) => (d.required ? 'Oui' : 'Non') },
              {
                key: 'active',
                label: 'Statut',
                render: (d) =>
                  badge({ label: d.active === false ? 'Désactivé' : 'Actif', tone: d.active === false ? 'neutral' : 'success' }),
              },
              {
                key: 'id',
                label: 'Actions',
                render: (d) =>
                  h(
                    'div',
                    { class: 'row-actions' },
                    button({ label: 'Renommer', onClick: () => openRename(d), attrs: { 'aria-label': `Renommer ${d.label}` } }),
                    button({
                      label: d.active === false ? 'Activer' : 'Désactiver',
                      onClick: run(() => customFields.setActive(d.id, d.active === false)),
                      attrs: { 'aria-label': `${d.active === false ? 'Activer' : 'Désactiver'} ${d.label}` },
                    }),
                  ),
              },
            ],
            rows: defs,
          }),
        );
      } catch (error) {
        host.replaceChildren(dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    root.append(
      button({ label: 'Nouveau champ', variant: 'primary', onClick: openCreate, attrs: { 'data-action': 'new-custom-field' } }),
      host,
    );
    refresh();
    return root;
  };
}
