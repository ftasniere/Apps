import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { field, governanceForm, optional, resourceOptions, selectField } from '../components/governance-fields.js';
import { modal } from '../components/modal.js';
import { openTemplateBuilder } from '../components/template-builder.js';
import { table } from '../components/table.js';
import { summarizeTemplate } from '../../modules/settings/template-rules.js';
import { confirmDialog, dataError, loadingBlock } from './page-helpers.js';

const KIND_LABEL = { phase: 'Phase', task: 'Tâche', dependency: 'Dépendance', milestone: 'Jalon', risk: 'Risque', document: 'Document' };

/** Modèles de projet : création, aperçu de l'application, création d'un projet depuis un modèle. */
export function createTemplatesPage({ templates, listResources, suggestCode, auth, notifier, router }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Modèles de projet'), host);
    const notify = (level, message) => notifier.notify({ level, message });

    async function showPreview(tpl) {
      try {
        const { summary, plan, problems } = await templates.preview(tpl.id);
        const dialog = modal({
          title: `Aperçu : ${tpl.name}`,
          children: [
            h(
              'div',
              { class: 'stack', 'data-role': 'template-preview' },
              h(
                'p',
                {},
                `${summary.phases} phase(s), ${summary.tasks} tâche(s), ${summary.milestones} jalon(s), ${summary.risks} risque(s), ${summary.documents} document(s).`,
              ),
              ...problems.map((p) => h('p', { class: 'form-error', role: 'alert' }, p)),
              ...plan.warnings.map((w) => h('p', { class: 'form-warning', role: 'note' }, h('strong', {}, 'Attention : '), w)),
              h(
                'ol',
                { 'aria-label': 'Éléments créés à l’application' },
                ...plan.steps.map((s) => h('li', {}, `${KIND_LABEL[s.kind]} : ${s.label}`)),
              ),
              h('div', { class: 'modal__actions' }, button({ label: 'Fermer', onClick: () => dialog.close() })),
            ),
          ],
        });
        dialog.open();
      } catch (e) {
        notify('error', toUserMessage(e));
      }
    }

    async function newProject(tpl) {
      const [resources, code] = await Promise.all([listResources(), suggestCode()]);
      governanceForm({
        title: `Nouveau projet depuis « ${tpl.name} »`,
        intro: 'Le projet reçoit les valeurs par défaut du modèle, puis ses phases, tâches, jalons, risques et documents.',
        submitLabel: 'Créer le projet',
        fields: [
          field({ label: 'Nom du projet', name: 'name', required: true, autocomplete: 'off' }),
          field({ label: 'Code', name: 'code', value: code, required: true, autocomplete: 'off' }),
          selectField({
            label: 'Chef de projet',
            name: 'managerId',
            options: resourceOptions(resources),
            empty: 'Choisir…',
            required: true,
          }),
          field({ label: 'Début prévu', name: 'plannedStart', type: 'date' }),
          field({ label: 'Fin prévue', name: 'plannedEnd', type: 'date' }),
        ],
        onSubmit: async (v) => {
          const { project } = await templates.createProject(tpl.id, {
            name: v.name,
            code: v.code,
            managerId: optional(v.managerId),
            status: 'idea',
            plannedStart: optional(v.plannedStart),
            plannedEnd: optional(v.plannedEnd),
          });
          notify('success', `Projet « ${project.name} » créé depuis le modèle.`);
          router.navigate(`/projets/${project.id}`);
        },
      });
    }

    async function refresh() {
      try {
        const all = await templates.list({ includeArchived: true });
        const canWrite = await templates.canManage();
        const open = (tpl) =>
          openTemplateBuilder({
            template: tpl,
            onSubmit: async (input) => {
              if (tpl) await templates.update(tpl.id, input);
              else await templates.create(input);
              notify('success', tpl ? 'Modèle mis à jour.' : 'Modèle créé.');
              await refresh();
            },
          });
        replace(
          host,
          canWrite
            ? button({
                label: 'Nouveau modèle',
                variant: 'primary',
                onClick: () => open(undefined),
                attrs: { 'data-action': 'new-template' },
              })
            : null,
          table({
            caption: 'Modèles de projet',
            emptyText: 'Aucun modèle de projet.',
            rows: all,
            columns: [
              { key: 'name', label: 'Nom' },
              {
                key: 'content',
                label: 'Contenu',
                render: (t) => {
                  const s = summarizeTemplate(t);
                  return `${s.tasks} tâche(s), ${s.risks} risque(s), ${s.documents} document(s)`;
                },
              },
              { key: 'version', label: 'Version', render: (t) => `v${t.version ?? 1}` },
              {
                key: 'active',
                label: 'État',
                render: (t) => badge({ label: t.active === false ? 'Archivé' : 'Actif', tone: t.active === false ? 'neutral' : 'success' }),
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (t) =>
                  h(
                    'span',
                    { class: 'toolbar' },
                    button({
                      label: 'Aperçu',
                      onClick: () => showPreview(t),
                      attrs: { 'aria-label': `Aperçu du modèle ${t.name}`, 'data-action': 'preview-template' },
                    }),
                    t.active !== false && auth.can('projects.create')
                      ? button({
                          label: 'Créer un projet',
                          variant: 'primary',
                          onClick: () => newProject(t),
                          attrs: { 'aria-label': `Créer un projet depuis ${t.name}`, 'data-action': 'create-from-template' },
                        })
                      : null,
                    t.active !== false && canWrite
                      ? button({ label: 'Modifier', onClick: () => open(t), attrs: { 'aria-label': `Modifier le modèle ${t.name}` } })
                      : null,
                    t.active !== false && canWrite
                      ? button({
                          label: 'Archiver',
                          onClick: () =>
                            confirmDialog({
                              title: 'Archiver le modèle',
                              message: `Archiver « ${t.name} » ? Les projets déjà créés ne sont pas modifiés.`,
                              confirmLabel: 'Archiver',
                              onConfirm: async () => {
                                await templates.archive(t.id);
                                notify('success', 'Modèle archivé.');
                                await refresh();
                              },
                            }),
                          attrs: { 'aria-label': `Archiver le modèle ${t.name}` },
                        })
                      : null,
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
