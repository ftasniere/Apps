import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { openFieldBuilder } from '../components/field-builder.js';
import { governanceForm, lines, textareaField, field as textField } from '../components/governance-fields.js';
import { table } from '../components/table.js';
import { ENTITIES, FIELD_TYPES } from '../../modules/settings/custom-field-rules.js';
import { confirmDialog, dataError, loadingBlock } from './page-helpers.js';

const entityLabel = (code) => ENTITIES.find((e) => e.code === code)?.label ?? code;
const typeLabel = (code) => FIELD_TYPES.find((t) => t.code === code)?.label ?? code;

/** Champs personnalisés (Administrateur) : projets, tâches, risques, ressources, décisions. */
export function createCustomFieldsPage({ fields, notifier, router, onConfigChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Champs personnalisés'), host);
    const notify = (level, message) => notifier.notify({ level, message });
    let filter = '';

    async function refresh() {
      try {
        const [all, valueLists] = await Promise.all([fields.list(), fields.listValueLists()]);
        const shown = all.filter((f) => !filter || f.entity === filter);
        const act = (task, success) => async () => {
          try {
            await task();
            notify('success', success);
            await onConfigChanged?.();
          } catch (e) {
            notify('error', toUserMessage(e));
          }
          await refresh();
        };
        const open = (def) =>
          openFieldBuilder({
            field: def,
            entity: filter || 'project',
            fields: all,
            valueLists,
            onPreview: (input) => (def ? fields.update(def.id, input, { dryRun: true }) : fields.create(input, { dryRun: true })),
            onSubmit: async (input) => {
              if (def) await fields.update(def.id, input);
              else await fields.create(input);
              notify('success', def ? 'Champ mis à jour.' : 'Champ créé.');
              await onConfigChanged?.();
              await refresh();
            },
          });
        const rules = (f) =>
          h(
            'span',
            { class: 'toolbar' },
            f.required ? badge({ label: 'Obligatoire', tone: 'warning' }) : null,
            f.showInList ? badge({ label: 'En liste' }) : null,
            f.filterable ? badge({ label: 'Filtrable' }) : null,
            f.exportable === false ? badge({ label: 'Non exporté' }) : null,
            f.visibleWhen || f.requiredWhen ? badge({ label: 'Conditionnel', tone: 'info' }) : null,
          );
        replace(
          host,
          h(
            'div',
            { class: 'toolbar' },
            button({
              label: 'Nouveau champ',
              variant: 'primary',
              icon: 'parametres',
              onClick: () => open(undefined),
              attrs: { 'data-action': 'new-custom-field' },
            }),
            h(
              'label',
              {},
              'Entité : ',
              h(
                'select',
                { class: 'input', 'aria-label': 'Filtrer par entité', onChange: (e) => ((filter = e.target.value), refresh()) },
                h('option', { value: '' }, 'Toutes'),
                ...ENTITIES.map((e) => h('option', { value: e.code, selected: e.code === filter }, e.label)),
              ),
            ),
          ),
          table({
            caption: 'Champs personnalisés',
            emptyText: 'Aucun champ personnalisé défini.',
            rows: shown,
            columns: [
              { key: 'entity', label: 'Entité', render: (f) => entityLabel(f.entity) },
              { key: 'label', label: 'Libellé' },
              { key: 'key', label: 'Clé' },
              { key: 'type', label: 'Type', render: (f) => typeLabel(f.type) },
              { key: 'rules', label: 'Règles', render: rules },
              {
                key: 'active',
                label: 'État',
                render: (f) => badge({ label: f.active === false ? 'Archivé' : 'Actif', tone: f.active === false ? 'neutral' : 'success' }),
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (f) =>
                  h(
                    'span',
                    { class: 'toolbar' },
                    button({
                      label: 'Modifier',
                      onClick: () => open(f),
                      attrs: { 'aria-label': `Modifier le champ ${f.label}`, 'data-action': 'edit-custom-field' },
                    }),
                    f.active === false
                      ? button({
                          label: 'Réactiver',
                          onClick: act(() => fields.setActive(f.id, true), 'Champ réactivé.'),
                          attrs: { 'aria-label': `Réactiver le champ ${f.label}` },
                        })
                      : button({
                          label: 'Archiver',
                          onClick: () =>
                            confirmDialog({
                              title: 'Archiver le champ',
                              message: `Archiver « ${f.label} » ? Les valeurs déjà saisies sont conservées et restent lisibles ; le champ n’apparaît plus dans les formulaires.`,
                              confirmLabel: 'Archiver',
                              onConfirm: async () => {
                                await fields.setActive(f.id, false);
                                notify('success', 'Champ archivé.');
                                await onConfigChanged?.();
                                await refresh();
                              },
                            }),
                          attrs: { 'aria-label': `Archiver le champ ${f.label}` },
                        }),
                  ),
              },
            ],
          }),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    refresh();
    return root;
  };
}

const valueLines = (values = []) =>
  values
    .filter((v) => v.active !== false)
    .map((v) => `${v.code} | ${v.label}`)
    .join('\n');
const parseValues = (text) =>
  lines(text).map((line) => {
    const [code, ...label] = line.split('|');
    return { code: code.trim(), label: label.join('|').trim() };
  });

/** Listes de valeurs partagées par les champs « liste déroulante » (Administrateur, ou Gestionnaire si le droit est ouvert). */
export function createValueListsPage({ fields, notifier, router }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Listes de valeurs'), host);
    const notify = (level, message) => notifier.notify({ level, message });

    async function refresh() {
      try {
        const lists = await fields.listValueLists({ includeArchived: true });
        const open = (list) =>
          governanceForm({
            title: list ? `Modifier « ${list.name} »` : 'Nouvelle liste de valeurs',
            submitLabel: list ? 'Enregistrer' : 'Créer',
            fields: [
              textField({ label: 'Nom', name: 'name', value: list?.name ?? '', required: true, autocomplete: 'off' }),
              textareaField({
                label: 'Valeurs',
                name: 'values',
                value: valueLines(list?.values),
                rows: 6,
                hint: 'Une valeur par ligne : code | libellé. Une valeur retirée reste lisible dans les données existantes.',
              }),
            ],
            onSubmit: async (v) => {
              const input = { name: v.name, values: parseValues(v.values) };
              if (list) await fields.updateValueList(list.id, input);
              else await fields.createValueList(input);
              notify('success', list ? 'Liste mise à jour.' : 'Liste créée.');
              await refresh();
            },
          });
        replace(
          host,
          button({
            label: 'Nouvelle liste',
            variant: 'primary',
            onClick: () => open(undefined),
            attrs: { 'data-action': 'new-value-list' },
          }),
          table({
            caption: 'Listes de valeurs',
            emptyText: 'Aucune liste de valeurs.',
            rows: lists,
            columns: [
              { key: 'name', label: 'Nom' },
              {
                key: 'values',
                label: 'Valeurs',
                render: (l) =>
                  l.values
                    .filter((v) => v.active !== false)
                    .map((v) => v.label)
                    .join(', '),
              },
              {
                key: 'active',
                label: 'État',
                render: (l) =>
                  badge({ label: l.active === false ? 'Archivée' : 'Active', tone: l.active === false ? 'neutral' : 'success' }),
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (l) =>
                  l.active === false
                    ? '—'
                    : h(
                        'span',
                        { class: 'toolbar' },
                        button({ label: 'Modifier', onClick: () => open(l), attrs: { 'aria-label': `Modifier la liste ${l.name}` } }),
                        button({
                          label: 'Archiver',
                          onClick: () =>
                            confirmDialog({
                              title: 'Archiver la liste',
                              message: `Archiver « ${l.name} » ? Impossible tant qu’un champ actif l’utilise.`,
                              confirmLabel: 'Archiver',
                              onConfirm: async () => {
                                await fields.archiveValueList(l.id);
                                notify('success', 'Liste archivée.');
                                await refresh();
                              },
                            }),
                          attrs: { 'aria-label': `Archiver la liste ${l.name}` },
                        }),
                      ),
              },
            ],
          }),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    refresh();
    return root;
  };
}
