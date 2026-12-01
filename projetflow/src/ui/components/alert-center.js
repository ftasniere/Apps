import { h } from '../../core/dom.js';
import { badge } from './badge.js';
import { button } from './button.js';
import { table } from './table.js';
import { ALERT_TYPES } from '../../modules/governance/alert-service.js';
import { formatDateTime } from '../pages/page-helpers.js';

const SEVERITY = { critical: ['Critique', 'danger'], warning: ['À surveiller', 'warning'], info: ['Information', 'info'] };

/**
 * Centre d'alertes : alertes ouvertes (à acquitter avec un motif) puis alertes acquittées,
 * qui restent consultables : une alerte critique n'est jamais masquée silencieusement.
 */
export function alertCenter({ open, acknowledged, projectName, userName, canAcknowledge, onAcknowledge }) {
  const severity = (a) => badge({ label: SEVERITY[a.severity][0], tone: SEVERITY[a.severity][1] });
  const project = (a) => h('a', { href: `#/projets/${a.projectId}` }, projectName(a.projectId));
  return h(
    'div',
    { class: 'stack', 'data-role': 'alert-center' },
    h('h2', {}, `Alertes à traiter (${open.length})`),
    table({
      caption: 'Alertes ouvertes',
      emptyText: 'Aucune alerte à traiter.',
      rows: open,
      columns: [
        { key: 'severity', label: 'Gravité', render: severity },
        { key: 'type', label: 'Type', render: (a) => ALERT_TYPES[a.type] },
        { key: 'project', label: 'Projet', render: project },
        { key: 'message', label: 'Détail' },
        {
          key: 'actions',
          label: 'Actions',
          render: (a) =>
            canAcknowledge
              ? button({
                  label: 'Acquitter',
                  onClick: () => onAcknowledge(a),
                  attrs: { 'data-action': 'acknowledge', 'aria-label': `Acquitter l’alerte : ${a.message}` },
                })
              : '—',
        },
      ],
    }),
    h('h2', {}, `Alertes acquittées (${acknowledged.length})`),
    table({
      caption: 'Alertes acquittées',
      emptyText: 'Aucune alerte acquittée.',
      rows: acknowledged,
      columns: [
        { key: 'severity', label: 'Gravité', render: severity },
        { key: 'type', label: 'Type', render: (a) => ALERT_TYPES[a.type] },
        { key: 'project', label: 'Projet', render: project },
        { key: 'message', label: 'Détail' },
        {
          key: 'ack',
          label: 'Acquittement',
          render: (a) => `${userName(a.acknowledgement.by)}, le ${formatDateTime(a.acknowledgement.at)} : ${a.acknowledgement.reason}`,
        },
      ],
    }),
  );
}
