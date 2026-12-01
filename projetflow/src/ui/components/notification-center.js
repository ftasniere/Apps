/** Liste de notifications de communication : lues (local au poste), écartées, envois e-mail ou Teams à confirmer. */
import { h } from '../../core/dom.js';
import { NOTIFICATION_CHANNELS, labelOf } from '../../modules/communication/communication-model.js';
import { NOTIFICATION_STATUSES, TRIGGERS } from '../../modules/communication/notification-service.js';
import { badge } from './badge.js';
import { button } from './button.js';
import { table } from './table.js';
import { formatDateTime } from '../pages/page-helpers.js';

const TONE = { unread: 'info', to_send: 'warning', sent: 'success', dismissed: 'neutral' };

/**
 * @param {{ items: object[], readIds: Set<string>, can: { dismiss: boolean, send: boolean },
 *   onRead: (ids: string[]) => void, onDismiss: (id: string) => void, onSend: (n: object) => void, caption: string, emptyText: string }} options
 */
export function notificationCenter({ items, readIds, can, onRead, onDismiss, onSend, caption, emptyText }) {
  const unread = items.filter((n) => n.status === 'unread' && !readIds.has(n.id));
  return h(
    'div',
    { class: 'stack', 'data-role': 'notification-center' },
    h(
      'div',
      { class: 'toolbar' },
      h('p', { role: 'status', 'data-role': 'unread-count' }, `${unread.length} non lue(s)`),
      unread.length
        ? button({
            label: 'Tout marquer comme lu',
            onClick: () => onRead(unread.map((n) => n.id)),
            attrs: { 'data-action': 'mark-all-read' },
          })
        : null,
    ),
    table({
      caption,
      emptyText,
      columns: [
        { key: 'createdAt', label: 'Date', render: (n) => formatDateTime(n.createdAt) },
        {
          key: 'title',
          label: 'Notification',
          render: (n) =>
            h(
              'span',
              {},
              n.status === 'unread' && !readIds.has(n.id) ? h('strong', {}, n.title) : n.title,
              h('br'),
              h('span', { class: 'muted' }, n.message),
            ),
        },
        { key: 'trigger', label: 'Déclencheur', render: (n) => TRIGGERS.find((t) => t.code === n.trigger)?.label ?? n.trigger },
        { key: 'channel', label: 'Canal', render: (n) => labelOf(NOTIFICATION_CHANNELS, n.channel) },
        {
          key: 'status',
          label: 'Statut',
          render: (n) =>
            badge({
              label: n.status === 'unread' && readIds.has(n.id) ? 'Lue' : labelOf(NOTIFICATION_STATUSES, n.status),
              tone: TONE[n.status] ?? 'neutral',
            }),
        },
        {
          key: 'actions',
          label: 'Actions',
          render: (n) =>
            h(
              'div',
              { class: 'row-actions' },
              n.linkedEntities?.[0]?.type === 'document' ? h('a', { href: `#/documents/${n.linkedEntities[0].id}` }, 'Ouvrir') : null,
              n.status === 'unread' && !readIds.has(n.id)
                ? button({
                    label: 'Marquer comme lue',
                    variant: 'ghost',
                    onClick: () => onRead([n.id]),
                    attrs: { 'data-action': 'mark-read', 'aria-label': `Marquer comme lue : ${n.title}` },
                  })
                : null,
              n.status === 'to_send' && can.send
                ? button({
                    label: 'Préparer l’envoi',
                    variant: 'ghost',
                    onClick: () => onSend(n),
                    attrs: { 'data-action': 'confirm-send', 'aria-label': `Préparer l’envoi : ${n.title}` },
                  })
                : null,
              can.dismiss && n.status !== 'dismissed'
                ? button({
                    label: 'Écarter',
                    variant: 'ghost',
                    onClick: () => onDismiss(n.id),
                    attrs: { 'data-action': 'dismiss', 'aria-label': `Écarter : ${n.title}` },
                  })
                : null,
            ),
        },
      ],
      rows: items,
    }),
  );
}
