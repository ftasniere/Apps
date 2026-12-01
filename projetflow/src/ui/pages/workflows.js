import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { card } from '../components/card.js';
import { previewDialog } from '../components/settings-form.js';
import { workflowBuilder } from '../components/workflow-builder.js';
import { governanceForm, textareaField } from '../components/governance-fields.js';
import { table } from '../components/table.js';
import { dataError, formatDateTime, loadingBlock } from './page-helpers.js';

const STATE_LABEL = { pending: 'En attente', approved: 'Approuvée', rejected: 'Rejetée', consumed: 'Utilisée' };
const STATE_TONE = { pending: 'warning', approved: 'success', rejected: 'danger', consumed: 'neutral' };
const ROLE_LABEL = { manager: 'Gestionnaire', admin: 'Administrateur' };

/** Workflows (Administrateur) : cycle de vie des projets (brouillon → validation → activation) et approbations en cours. */
export function createWorkflowsPage({ workflows, listProjects, auth, notifier, router, onConfigChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Workflows'), host);
    const notify = (level, message) => notifier.notify({ level, message });
    let current; // état édité (conservé entre deux rechargements tant qu'il n'est pas enregistré)

    async function refresh(keepEdition = false) {
      try {
        const [active, draft, approvals, projects] = await Promise.all([
          workflows.getActive(),
          workflows.getDraft(),
          workflows.listApprovals(),
          listProjects(),
        ]);
        const names = new Map(projects.map((p) => [p.id, p.name]));
        const canAdmin = auth.can('settings.global.update');
        const problems = h('div', { class: 'stack', 'data-role': 'problems', 'aria-live': 'polite' });
        const builder = workflowBuilder({
          value: keepEdition && current ? current : (draft ?? active ?? { stages: [], statuses: [], transitions: [] }),
        });
        const read = () => (current = builder.read());
        const act = (task, success) => async () => {
          try {
            await task();
            notify('success', success);
            await onConfigChanged?.();
            await refresh();
          } catch (e) {
            notify('error', toUserMessage(e));
          }
        };

        const activeCard = card({
          title: 'Cycle de vie actif',
          children: [
            active
              ? h(
                  'p',
                  {},
                  `Version ${active.version} — ${active.statuses.length} statuts, ${active.transitions.length} transitions, activée le ${formatDateTime(active.activatedAt)}.`,
                )
              : h('p', {}, 'Aucun cycle de vie actif : les statuts de projet sont libres (aucune règle de transition).'),
            active && canAdmin
              ? button({
                  label: 'Revenir aux statuts libres',
                  onClick: () =>
                    previewDialog({
                      title: 'Désactiver le cycle de vie',
                      load: async () => ({
                        status: 'preview',
                        preview: { warnings: ['Les transitions de statut ne seront plus contrôlées.'], changes: [] },
                      }),
                      apply: () => workflows.deactivate(),
                      notify,
                      success: 'Cycle de vie désactivé.',
                      onApplied: async () => (await onConfigChanged?.(), refresh()),
                    }),
                  attrs: { 'data-action': 'deactivate-lifecycle' },
                })
              : null,
          ],
        });

        const editor = canAdmin
          ? card({
              title: 'Éditeur de cycle de vie',
              children: [
                h(
                  'div',
                  { class: 'toolbar' },
                  button({
                    label: 'Charger le cycle de vie recommandé',
                    onClick: async () => ((current = await workflows.loadRecommended()), refresh(true)),
                    attrs: { 'data-action': 'load-recommended' },
                  }),
                  active
                    ? button({ label: 'Partir du cycle actif', onClick: () => ((current = structuredClone(active)), refresh(true)) })
                    : null,
                ),
                builder.element,
                problems,
                h(
                  'div',
                  { class: 'toolbar' },
                  button({
                    label: 'Enregistrer le brouillon',
                    onClick: act(() => workflows.saveDraft(read()), 'Brouillon enregistré.'),
                    attrs: { 'data-action': 'save-draft' },
                  }),
                  button({
                    label: 'Valider',
                    onClick: async () => {
                      try {
                        await workflows.saveDraft(read());
                        const { problems: list } = await workflows.validate();
                        replace(
                          problems,
                          list.length
                            ? h('ul', { class: 'form-error', role: 'alert' }, ...list.map((p) => h('li', {}, p)))
                            : h('p', { role: 'status' }, 'Cycle de vie valide : il peut être activé.'),
                        );
                      } catch (e) {
                        notify('error', toUserMessage(e));
                      }
                    },
                    attrs: { 'data-action': 'validate-lifecycle' },
                  }),
                  button({
                    label: 'Prévisualiser et activer',
                    variant: 'primary',
                    onClick: async () => {
                      try {
                        await workflows.saveDraft(read());
                      } catch (e) {
                        return notify('error', toUserMessage(e));
                      }
                      previewDialog({
                        title: 'Activer le cycle de vie',
                        load: () => workflows.activate({ dryRun: true }),
                        apply: () => workflows.activate(),
                        notify,
                        success: 'Cycle de vie activé.',
                        onApplied: async () => ((current = undefined), await onConfigChanged?.(), refresh()),
                      });
                    },
                    attrs: { 'data-action': 'activate-lifecycle' },
                  }),
                ),
              ],
            })
          : null;

        const decide = (request, decision) => {
          if (decision === 'approved') return act(() => workflows.decideApproval(request.id, { decision }), 'Transition approuvée.')();
          return governanceForm({
            title: 'Rejeter la demande',
            submitLabel: 'Rejeter',
            fields: [textareaField({ label: 'Motif du rejet (obligatoire)', name: 'comment', rows: 3 })],
            onSubmit: async (v) => {
              await workflows.decideApproval(request.id, { decision, comment: v.comment });
              notify('success', 'Demande rejetée.');
              await refresh();
            },
          });
        };
        const approvalsCard = card({
          title: 'Demandes d’approbation',
          children: [
            table({
              caption: 'Demandes d’approbation',
              emptyText: 'Aucune demande d’approbation.',
              rows: approvals,
              columns: [
                { key: 'project', label: 'Projet', render: (a) => names.get(a.projectId) ?? a.projectId },
                { key: 'transition', label: 'Transition', render: (a) => `${a.from} → ${a.to}` },
                { key: 'roles', label: 'Approbateurs', render: (a) => a.roles.map((r) => ROLE_LABEL[r]).join(', ') },
                {
                  key: 'state',
                  label: 'État',
                  render: (a) => badge({ label: STATE_LABEL[a.state] ?? a.state, tone: STATE_TONE[a.state] }),
                },
                { key: 'at', label: 'Demandée le', render: (a) => formatDateTime(a.requestedAt) },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (a) =>
                    a.state === 'pending' && a.roles.includes(auth.state().profile)
                      ? h(
                          'span',
                          { class: 'toolbar' },
                          button({
                            label: 'Approuver',
                            variant: 'primary',
                            onClick: () => decide(a, 'approved'),
                            attrs: { 'data-action': 'approve' },
                          }),
                          button({
                            label: 'Rejeter',
                            variant: 'danger',
                            onClick: () => decide(a, 'rejected'),
                            attrs: { 'data-action': 'reject' },
                          }),
                        )
                      : '—',
                },
              ],
            }),
          ],
        });
        replace(
          host,
          activeCard,
          editor,
          approvalsCard,
          h('p', {}, h('a', { href: '#/parametres/planning' }, 'Workflow des tâches (colonnes du Kanban) et jours fériés →')),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    refresh();
    return root;
  };
}
