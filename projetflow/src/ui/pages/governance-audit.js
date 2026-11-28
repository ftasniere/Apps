import { alert } from '../components/alert.js';
import { table } from '../components/table.js';
import { formatDateTime } from './page-helpers.js';

/** Historique complet des actions de gouvernance d'un projet (journal d'audit partagé) : Gestionnaire et Administrateur. */
export function createGovernanceAuditView({ history }) {
  return async function auditView(env) {
    if (!env.can('audit.read'))
      return alert({ level: 'info', message: 'L’historique est réservé aux Gestionnaires et aux Administrateurs.' });
    const entries = await history(env.projectId);
    return table({
      caption: 'Historique de gouvernance',
      emptyText: 'Aucune action journalisée pour ce projet.',
      rows: entries,
      columns: [
        { key: 'at', label: 'Date', render: (e) => formatDateTime(e.at) },
        { key: 'actorId', label: 'Auteur', render: (e) => e.actorId ?? '—' },
        { key: 'action', label: 'Action' },
        { key: 'objectId', label: 'Objet' },
        { key: 'reason', label: 'Motif', render: (e) => e.reason ?? '' },
        { key: 'newValue', label: 'Détail', render: (e) => (e.newValue ? JSON.stringify(e.newValue) : '') },
      ],
    });
  };
}
