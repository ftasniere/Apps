import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { dataError, loadingBlock } from './page-helpers.js';

export const GOVERNANCE_VIEWS = Object.freeze([
  ['risques', 'Risques'],
  ['matrice', 'Matrice'],
  ['actions', 'Actions'],
  ['decisions', 'Décisions'],
  ['changements', 'Changements'],
  ['comite', 'Comités de pilotage'],
  ['historique', 'Historique'],
]);

/**
 * Coquille des écrans de gouvernance d'un projet (#/projets/:id/gouvernance/:vue) : en-tête, navigation entre écrans,
 * chargement commun (projet, personnes) et exécution des actions avec messages clairs.
 * Chaque vue est une fonction `(env) => Promise<Node>` ; les droits sont revérifiés par les services.
 */
export function createGovernanceShell({
  views,
  getProject,
  listResources,
  auth,
  notifier,
  router,
  onDataChanged,
  docsHref,
  contextual = null,
  now = Date.now,
}) {
  return function render(ctx) {
    const projectId = ctx.params.id;
    const view = GOVERNANCE_VIEWS.some(([slug]) => slug === ctx.params.vue) ? ctx.params.vue : 'risques';
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack', 'data-governance-view': view }, host);
    const notify = (level, message) => notifier.notify({ level, message });

    async function reload() {
      try {
        const [project, resources] = await Promise.all([getProject(projectId), listResources()]);
        const names = new Map(resources.map((r) => [r.id, r.displayName]));
        const env = {
          projectId,
          project,
          resources,
          resourceName: (id) => names.get(id) ?? '—',
          /** Lien vers les documents liés à un objet (null si le module « Documents » est désactivé ou non autorisé). */
          docsHref,
          contextual,
          can: (permission) => auth.can(permission, project),
          notify,
          reload,
          today: new Date(now()).toISOString().slice(0, 10),
          /** Exécute une action de service, notifie et recharge. */
          act: (task, success) => async () => {
            try {
              const result = await task();
              const queued = result?.status === 'queued';
              notify(queued ? 'warning' : 'success', queued ? 'Modification en attente de synchronisation.' : success);
            } catch (error) {
              notify('error', toUserMessage(error));
            }
            await reload();
          },
          /** Variante pour les formulaires : l'erreur reste dans la fenêtre. */
          submit: (task, success) => async (input) => {
            await task(input);
            notify('success', success);
            await reload();
          },
        };
        const body = await views[view](env);
        replace(
          host,
          h('p', {}, h('a', { href: `#/projets/${projectId}` }, '← ', project.name)),
          h('h1', {}, `Gouvernance : ${project.name}`),
          h(
            'nav',
            { class: 'toolbar', 'aria-label': 'Écrans de gouvernance' },
            ...GOVERNANCE_VIEWS.map(([slug, label]) =>
              h(
                'a',
                {
                  class: slug === view ? 'btn btn--primary' : 'btn btn--secondary',
                  href: `#/projets/${projectId}/gouvernance/${slug}`,
                  'aria-current': slug === view ? 'page' : null,
                },
                label,
              ),
            ),
          ),
          body,
        );
      } catch (error) {
        replace(
          host,
          error.code === 'E_NOT_FOUND'
            ? alert({ level: 'error', message: 'Ce projet est introuvable ou vous n’y avez pas accès.' })
            : dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }),
          h('a', { href: '#/projets' }, '← Retour à la liste'),
        );
      }
    }

    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['risks', 'decisions', 'settings', 'projects', 'resources', 'audit'].includes(domain)) reload();
    });
    reload();
    return root;
  };
}
