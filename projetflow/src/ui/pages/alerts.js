import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alertCenter } from '../components/alert-center.js';
import { field, governanceForm } from '../components/governance-fields.js';
import { dataError, loadingBlock } from './page-helpers.js';

/** Page « Alertes » (#/alertes) : alertes de gouvernance de tous les projets visibles. */
export function createAlertsPage({ alerts, listProjects, auth, notifier, router, onDataChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Alertes'), host);

    async function load() {
      try {
        const [{ open, acknowledged }, projects] = await Promise.all([alerts.list(), listProjects()]);
        const names = new Map(projects.map((p) => [p.id, p.name]));
        replace(
          host,
          alertCenter({
            open,
            acknowledged,
            projectName: (id) => names.get(id) ?? id,
            userName: (id) => id ?? '—',
            canAcknowledge: auth.can('alerts.acknowledge'),
            onAcknowledge: (alert) =>
              governanceForm({
                title: 'Acquitter l’alerte',
                intro: `${alert.message} L’acquittement est partagé avec tous les postes et journalisé ; l’alerte réapparaît si la situation s’aggrave.`,
                submitLabel: 'Acquitter',
                fields: [field({ label: 'Motif', name: 'reason', required: true, autocomplete: 'off' })],
                onSubmit: async ({ reason }) => {
                  await alerts.acknowledge(alert.key, { reason });
                  notifier.notify({ level: 'success', message: 'Alerte acquittée.' });
                  await load();
                },
              }),
          }),
        );
      } catch (error) {
        replace(
          host,
          error.code === 'E_FS_NOT_CONNECTED'
            ? dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') })
            : h('p', { role: 'alert' }, toUserMessage(error)),
        );
      }
    }
    const off = onDataChanged?.(() => {
      if (!root.isConnected) return off();
      load();
    });
    load();
    return root;
  };
}
