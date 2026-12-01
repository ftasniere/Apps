/** Modèles associés aux fiches : document (variables fermées), checklist, tableau, formulaire, lien. Création et modification : Gestionnaire ; suppression : Administrateur. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { field, governanceForm, selectField, textareaField } from '../components/governance-fields.js';
import { csv, lines } from '../components/methodology-form-codec.js';
import { externalLink, labelIn, methodsNav } from '../components/methodology-ui.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, loadingBlock } from './page-helpers.js';

export function createMethodologyTemplatesPage({ methods, auth, notifier }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });

    function openForm(template) {
      const t = template ?? { kind: 'document' };
      governanceForm({
        title: template ? 'Modifier le modèle' : 'Nouveau modèle',
        submitLabel: template ? 'Enregistrer' : 'Créer',
        intro:
          'Document : variables {{projet.nom}}, {{projet.code}}, {{date.jour}}… (liste fermée, aucune expression). Checklist, formulaire : un élément par ligne. Tableau : colonnes séparées par des virgules.',
        fields: [
          field({ label: 'Nom', name: 'name', value: t.name ?? '', required: true }),
          field({ label: 'Description', name: 'description', value: t.description ?? '' }),
          selectField({
            label: 'Type',
            name: 'kind',
            options: methods.templates.kinds.map((k) => ({ value: k.code, label: k.label })),
            value: t.kind,
            required: true,
          }),
          field({ label: 'Type de document (code, modèles de document)', name: 'documentType', value: t.documentType ?? '' }),
          textareaField({ label: 'Contenu du modèle de document', name: 'body', value: t.body ?? '', rows: 6 }),
          textareaField({
            label: 'Éléments de checklist ou champs du formulaire (un par ligne)',
            name: 'lines',
            value: (t.items ?? t.fields ?? []).map((i) => i.text ?? i.label).join('\n'),
            rows: 4,
          }),
          field({ label: 'Colonnes du tableau (séparées par des virgules)', name: 'columns', value: (t.columns ?? []).join(', ') }),
          field({ label: 'Lien externe (https://…)', name: 'url', value: t.url ?? '' }),
        ],
        onSubmit: async (v) => {
          const input = { name: v.name, description: v.description, kind: v.kind, documentType: v.documentType || null };
          if (v.kind === 'document') input.body = v.body;
          if (v.kind === 'checklist') input.items = lines(v.lines).map((text) => ({ text }));
          if (v.kind === 'form') input.fields = lines(v.lines).map((label) => ({ label }));
          if (v.kind === 'table') input.columns = csv(v.columns);
          if (v.kind === 'link') input.url = v.url;
          if (template) await methods.templates.update(template.id, input);
          else await methods.templates.create(input);
          notify('success', template ? 'Modèle enregistré.' : 'Modèle créé.');
          await load();
        },
      });
    }

    async function load() {
      try {
        const list = await methods.templates.list();
        replace(
          host,
          methodsNav('/methodes/modeles', auth),
          h('h1', {}, 'Modèles associés aux fiches'),
          auth.can('methodology.update')
            ? button({
                label: 'Nouveau modèle',
                variant: 'primary',
                onClick: () => openForm(null),
                attrs: { 'data-action': 'new-template' },
              })
            : null,
          list.length
            ? table({
                caption: 'Modèles',
                columns: [
                  { key: 'name', label: 'Nom', render: (t) => (t.kind === 'link' ? externalLink(t.url, t.name) : t.name) },
                  { key: 'kind', label: 'Type', render: (t) => labelIn(methods.templates.kinds, t.kind) },
                  { key: 'description', label: 'Description', render: (t) => t.description || '—' },
                  { key: 'updatedAt', label: 'Mis à jour', render: (t) => formatDate(t.updatedAt) },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (t) =>
                      h(
                        'div',
                        { class: 'toolbar' },
                        auth.can('methodology.update')
                          ? button({
                              label: 'Modifier',
                              variant: 'ghost',
                              attrs: { 'aria-label': `Modifier le modèle « ${t.name} »`, 'data-action': 'edit-template' },
                              onClick: () => openForm(t),
                            })
                          : null,
                        auth.can('methodology.update')
                          ? button({
                              label: 'Dupliquer',
                              variant: 'ghost',
                              attrs: { 'aria-label': `Dupliquer le modèle « ${t.name} »`, 'data-action': 'duplicate-template' },
                              onClick: async () => {
                                try {
                                  await methods.templates.duplicate(t.id);
                                  notify('success', 'Modèle dupliqué.');
                                  await load();
                                } catch (e) {
                                  notify('error', toUserMessage(e));
                                }
                              },
                            })
                          : null,
                        auth.can('methodology.delete')
                          ? button({
                              label: 'Supprimer',
                              variant: 'ghost',
                              attrs: { 'aria-label': `Supprimer le modèle « ${t.name} »`, 'data-action': 'delete-template' },
                              onClick: () =>
                                confirmDialog({
                                  title: 'Supprimer le modèle',
                                  message: 'Suppression logique : les fiches qui le référencent ne sont pas modifiées.',
                                  confirmLabel: 'Supprimer',
                                  danger: true,
                                  reasonLabel: 'Motif (obligatoire)',
                                  onConfirm: async (reason) => {
                                    await methods.templates.remove(t.id, reason);
                                    notify('success', 'Modèle supprimé.');
                                    await load();
                                  },
                                }),
                            })
                          : null,
                      ),
                  },
                ],
                rows: list,
              })
            : alert({ level: 'info', message: 'Aucun modèle pour le moment.' }),
        );
      } catch (error) {
        replace(host, dataError(error));
      }
    }
    load();
    return host;
  };
}
