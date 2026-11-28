import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from '../../ui/components/button.js';
import { card } from '../../ui/components/card.js';
import { field } from '../../ui/components/field.js';
import { table } from '../../ui/components/table.js';
import { CATEGORIES } from '../planning/kanban-service.js';
import { dataError, formatDate, loadingBlock } from '../../ui/pages/page-helpers.js';

/** Réglages du planning (Administrateur) : colonnes/statuts du Kanban et jours fériés du calendrier ouvré. */
export function createPlanningSettingsView({ settings, notifier, router }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Réglages du planning'), host);
    const notify = (level, message) => notifier.notify({ level, message });

    async function refresh() {
      try {
        const [workflow, holidays] = await Promise.all([settings.getWorkflow(), settings.listHolidays()]);
        host.replaceChildren(workflowCard(workflow), holidaysCard(holidays));
      } catch (error) {
        host.replaceChildren(dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    function workflowCard(workflow) {
      const rows = h('div', { class: 'stack', 'data-role': 'workflow-rows' });
      const addRow = (s = {}, isNew = true) => {
        const row = h(
          'div',
          { class: 'field-row workflow-row', 'data-row': 'status' },
          h('input', {
            class: 'input',
            'aria-label': 'Code technique',
            name: 'code',
            value: s.code ?? '',
            readonly: !isNew,
            placeholder: 'code_technique',
          }),
          h('input', {
            class: 'input',
            'aria-label': 'Libellé de la colonne',
            name: 'label',
            value: s.label ?? '',
            placeholder: 'Libellé',
          }),
          h(
            'select',
            { class: 'input', 'aria-label': 'Catégorie', name: 'category' },
            ...CATEGORIES.map((c) => h('option', { value: c.code, selected: c.code === s.category }, c.label)),
          ),
          h('input', {
            class: 'input',
            'aria-label': 'Limite WIP (facultative)',
            name: 'wipLimit',
            type: 'number',
            min: 1,
            value: s.wipLimit ?? '',
            placeholder: 'WIP',
          }),
          h(
            'div',
            { class: 'row-actions' },
            button({
              label: '↑',
              variant: 'ghost',
              onClick: () => row.previousElementSibling && row.previousElementSibling.before(row),
              attrs: { 'aria-label': 'Monter la colonne' },
            }),
            button({
              label: '↓',
              variant: 'ghost',
              onClick: () => row.nextElementSibling && row.nextElementSibling.after(row),
              attrs: { 'aria-label': 'Descendre la colonne' },
            }),
            button({ label: 'Retirer', variant: 'ghost', onClick: () => row.remove(), attrs: { 'aria-label': 'Retirer la colonne' } }),
          ),
        );
        rows.append(row);
      };
      workflow.forEach((s) => addRow(s, false));
      const read = () =>
        [...rows.children].map((row) => ({
          code: row.querySelector('[name="code"]').value.trim(),
          label: row.querySelector('[name="label"]').value,
          category: row.querySelector('[name="category"]').value,
          ...(row.querySelector('[name="wipLimit"]').value ? { wipLimit: Number(row.querySelector('[name="wipLimit"]').value) } : {}),
        }));
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      return card({
        title: 'Colonnes du Kanban (statuts des tâches)',
        children: [
          h(
            'p',
            { class: 'field__hint' },
            'L’ordre des lignes est l’ordre des colonnes. Un statut encore utilisé par une tâche ne peut pas être retiré.',
          ),
          rows,
          error,
          h(
            'div',
            { class: 'toolbar' },
            button({ label: 'Ajouter une colonne', onClick: () => addRow(), attrs: { 'data-action': 'add-status' } }),
            button({
              label: 'Enregistrer le workflow',
              variant: 'primary',
              onClick: async () => {
                error.hidden = true;
                try {
                  await settings.saveWorkflow(read());
                  notify('success', 'Workflow enregistré.');
                  await refresh();
                } catch (e) {
                  error.textContent = toUserMessage(e);
                  error.hidden = false;
                }
              },
              attrs: { 'data-action': 'save-workflow' },
            }),
          ),
        ],
      });
    }

    function holidaysCard(holidays) {
      const form = h(
        'form',
        {
          class: 'stack',
          'data-form': 'holiday',
          novalidate: true,
          onSubmit: async (e) => {
            e.preventDefault();
            try {
              await settings.addHoliday({ date: form.elements.date.value, label: form.elements.label.value });
              notify('success', 'Jour férié ajouté : recalculez le planning des projets concernés.');
              await refresh();
            } catch (err) {
              notify('error', toUserMessage(err));
            }
          },
        },
        field({ label: 'Date', name: 'date', type: 'date', required: true }),
        field({ label: 'Libellé', name: 'label', required: true, autocomplete: 'off' }),
        button({ label: 'Ajouter', type: 'submit' }),
      );
      return card({
        title: 'Jours fériés (calendrier ouvré lundi–vendredi)',
        children: [
          table({
            caption: 'Jours fériés',
            emptyText: 'Aucun jour férié défini.',
            columns: [
              { key: 'date', label: 'Date', render: (x) => formatDate(x.date) },
              { key: 'label', label: 'Libellé' },
              {
                key: 'id',
                label: 'Action',
                render: (x) =>
                  button({
                    label: 'Retirer',
                    variant: 'ghost',
                    onClick: async () => {
                      try {
                        await settings.removeHoliday(x.id);
                        await refresh();
                      } catch (err) {
                        notify('error', toUserMessage(err));
                      }
                    },
                    attrs: { 'aria-label': `Retirer le jour férié ${x.label}` },
                  }),
              },
            ],
            rows: holidays,
          }),
          form,
        ],
      });
    }

    refresh();
    return root;
  };
}
