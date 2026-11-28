/** Modèles de documents : liste, création, modification, duplication, suppression, aperçu et génération (HTML, Markdown, DOCX). */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { DEFAULT_DOCUMENT_SETTINGS, labelOf } from '../../modules/documents/document-model.js';
import { BLOCKS, MAX_BODY, VARIABLES } from '../../modules/documents/document-template-engine.js';
import { TEMPLATE_FORMATS } from '../../modules/documents/document-template-service.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { documentPreview } from '../components/document-preview.js';
import { optionsOf } from '../components/document-ui.js';
import { field, governanceForm, selectField, textareaField } from '../components/governance-fields.js';
import { modal } from '../components/modal.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, loadingBlock } from './page-helpers.js';
import { documentsNav } from './documents.js';

const FORMAT_OPTIONS = TEMPLATE_FORMATS.map((f) => ({ value: f.code, label: f.label }));

export function createDocumentTemplatesPage({ docs, auth, notifier, router, onDataChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    const canManage = auth.can('documents.templates');
    const canGenerate = auth.can('documents.create');
    let state = null;

    const guard = (task) => async () => {
      try {
        await task();
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };
    const reload = async () => {
      await load();
      onDataChanged?.();
    };

    async function load() {
      try {
        const [templates, directory] = await Promise.all([docs.templates.list(), docs.service.directory()]);
        state = { templates, directory };
        paint();
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    function previewDialog(template) {
      const { directory } = state;
      const out = h('div', { 'data-role': 'preview-result', 'aria-live': 'polite' });
      const projectSelect = selectField({
        label: 'Projet pour l’aperçu',
        name: 'projectId',
        options: directory.projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
      });
      const show = guard(async () => {
        const result = await docs.templates.preview(template.id, { projectId: projectSelect.querySelector('select').value });
        replace(
          out,
          result.problems.length ? alert({ level: 'error', message: result.problems.join(' ') }) : documentPreview(result.blocks),
        );
      });
      const dialog = modal({
        title: `Aperçu : ${template.name}`,
        children: [
          h(
            'div',
            { class: 'stack' },
            projectSelect,
            button({ label: 'Actualiser l’aperçu', onClick: show, attrs: { 'data-action': 'refresh-preview' } }),
            out,
          ),
        ],
      });
      dialog.open();
      show();
    }

    function editForm(template) {
      const types = state.directory.settings.types ?? DEFAULT_DOCUMENT_SETTINGS.types;
      governanceForm({
        title: template ? 'Modifier le modèle' : 'Nouveau modèle',
        submitLabel: 'Enregistrer',
        intro: `Variables : ${VARIABLES.map((v) => `{{${v.name}}}`).join(', ')}. Blocs répétés : ${Object.keys(BLOCKS)
          .map((b) => `{{#${b}}} … {{/${b}}}`)
          .join(', ')}. Aucune autre expression n’est interprétée.`,
        fields: [
          field({ label: 'Nom du modèle', name: 'name', value: template?.name ?? '', required: true, autocomplete: 'off' }),
          selectField({ label: 'Type de document', name: 'type', options: optionsOf(types), value: template?.type ?? 'other' }),
          selectField({ label: 'Format de génération', name: 'format', options: FORMAT_OPTIONS, value: template?.format ?? 'docx' }),
          field({ label: 'Description', name: 'description', value: template?.description ?? '', autocomplete: 'off' }),
          textareaField({
            label: 'Contenu (Markdown simplifié : #, ##, ###, listes « - »)',
            name: 'body',
            value: template?.body ?? '',
            rows: 14,
            hint: `${MAX_BODY.toLocaleString('fr-FR')} caractères au maximum.`,
          }),
        ],
        onSubmit: async (v) => {
          const input = { name: v.name, type: v.type, format: v.format, description: v.description, body: v.body };
          if (template) await docs.templates.update(template.id, input);
          else await docs.templates.create(input);
          notify('success', 'Modèle enregistré.');
          await reload();
        },
      });
    }

    function generateForm(template) {
      const { directory } = state;
      governanceForm({
        title: `Générer depuis « ${template.name} »`,
        submitLabel: 'Générer le document',
        intro: 'Le fichier est enregistré dans le dossier de données de l’application (jamais écrasé) et une fiche en brouillon est créée.',
        fields: [
          selectField({
            label: 'Projet',
            name: 'projectId',
            required: true,
            options: directory.projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
          }),
          field({ label: 'Titre du document (facultatif)', name: 'title', autocomplete: 'off' }),
          selectField({ label: 'Format', name: 'format', options: FORMAT_OPTIONS, value: template.format }),
        ],
        onSubmit: async (v) => {
          const { document } = await docs.templates.generate(template.id, { projectId: v.projectId, title: v.title, format: v.format });
          notify('success', `Document « ${document.title} » généré (brouillon).`);
          onDataChanged?.();
          router.navigate(`/documents/${document.id}`);
        },
      });
    }

    function paint() {
      const { templates, directory } = state;
      const types = directory.settings.types;
      const rowActions = (t) =>
        h(
          'div',
          { class: 'row-actions' },
          button({
            label: 'Aperçu',
            variant: 'ghost',
            onClick: () => previewDialog(t),
            attrs: { 'data-action': 'preview-template', 'aria-label': `Aperçu du modèle ${t.name}` },
          }),
          canGenerate
            ? button({
                label: 'Générer',
                variant: 'ghost',
                onClick: () => generateForm(t),
                attrs: { 'data-action': 'generate-template', 'aria-label': `Générer depuis ${t.name}` },
              })
            : null,
          canManage
            ? [
                button({
                  label: 'Modifier',
                  variant: 'ghost',
                  onClick: () => editForm(t),
                  attrs: { 'data-action': 'edit-template', 'aria-label': `Modifier ${t.name}` },
                }),
                button({
                  label: 'Dupliquer',
                  variant: 'ghost',
                  onClick: guard(async () => {
                    await docs.templates.duplicate(t.id);
                    notify('success', 'Modèle dupliqué.');
                    await reload();
                  }),
                  attrs: { 'data-action': 'duplicate-template', 'aria-label': `Dupliquer ${t.name}` },
                }),
                button({
                  label: 'Supprimer',
                  variant: 'ghost',
                  attrs: { 'data-action': 'delete-template', 'aria-label': `Supprimer ${t.name}` },
                  onClick: () =>
                    confirmDialog({
                      title: 'Supprimer le modèle',
                      message: `Supprimer le modèle « ${t.name} » ? Les documents déjà générés ne sont pas modifiés.`,
                      confirmLabel: 'Supprimer',
                      danger: true,
                      onConfirm: async () => {
                        await docs.templates.remove(t.id);
                        notify('success', 'Modèle supprimé.');
                        await reload();
                      },
                    }),
                }),
              ]
            : null,
        );
      replace(
        host,
        h(
          'div',
          { class: 'toolbar' },
          canManage
            ? button({
                label: 'Nouveau modèle',
                variant: 'primary',
                onClick: () => editForm(null),
                attrs: { 'data-action': 'new-template' },
              })
            : null,
          canManage
            ? button({
                label: 'Importer les modèles standards',
                onClick: guard(async () => {
                  const { created } = await docs.templates.seedStandard();
                  notify('success', created ? `${created} modèle(s) importé(s).` : 'Les modèles standards sont déjà présents.');
                  await reload();
                }),
                attrs: { 'data-action': 'seed-templates' },
              })
            : null,
        ),
        table({
          caption: 'Modèles de documents',
          emptyText: canManage ? 'Aucun modèle. Importez les modèles standards ou créez le vôtre.' : 'Aucun modèle disponible.',
          columns: [
            {
              key: 'name',
              label: 'Modèle',
              render: (t) =>
                h('span', {}, h('strong', {}, t.name), t.description ? h('span', { class: 'muted' }, ` — ${t.description}`) : null),
            },
            { key: 'type', label: 'Type', render: (t) => labelOf(types, t.type) },
            { key: 'format', label: 'Format', render: (t) => labelOf(TEMPLATE_FORMATS, t.format) },
            { key: 'version', label: 'Version', render: (t) => `v${t.version}` },
            { key: 'updatedAt', label: 'Mis à jour', render: (t) => formatDate(t.updatedAt) },
            { key: 'actions', label: 'Actions', render: rowActions },
          ],
          rows: templates,
        }),
      );
    }

    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Modèles de documents'), documentsNav('/documents/modeles'), host);
  };
}
