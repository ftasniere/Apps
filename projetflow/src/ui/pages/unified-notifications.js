/** Centre de notifications unifié : filtres, marquage comme lu, préférences par catégorie (locales au poste). */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { severityLabel } from '../../core/notification-center.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { table } from '../components/table.js';
import { hrefOf } from './search-results.js';
import { formatDate, loadingBlock } from './page-helpers.js';

const TONE = { critical: 'danger', warning: 'warning', info: 'info' };

export function createUnifiedNotificationsPage({ notifications, notifier, onChanged }) {
  return function render() {
    const state = { categories: [], severity: '', unreadOnly: false, text: '' };
    const body = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });

    async function load() {
      try {
        const [r, prefs] = await Promise.all([
          notifications.list({
            categories: state.categories,
            severities: state.severity ? [state.severity] : [],
            unreadOnly: state.unreadOnly,
            text: state.text,
          }),
          notifications.preferences(),
        ]);
        const labelOf = (code) => notifications.categories.find((c) => c.code === code)?.label ?? code;
        const form = h(
          'form',
          { class: 'stack', 'aria-label': 'Filtrer les notifications', onSubmit: (e) => e.preventDefault() },
          h(
            'div',
            { class: 'filter-grid' },
            h(
              'div',
              { class: 'field' },
              h('label', { class: 'field__label', for: 'notif-category' }, 'Catégorie'),
              h(
                'select',
                {
                  class: 'input',
                  id: 'notif-category',
                  onChange: (e) => ((state.categories = e.target.value ? [e.target.value] : []), load()),
                },
                h('option', { value: '' }, 'Toutes'),
                ...notifications.categories.map((c) => h('option', { value: c.code, selected: state.categories[0] === c.code }, c.label)),
              ),
            ),
            h(
              'div',
              { class: 'field' },
              h('label', { class: 'field__label', for: 'notif-severity' }, 'Importance'),
              h(
                'select',
                { class: 'input', id: 'notif-severity', onChange: (e) => ((state.severity = e.target.value), load()) },
                h('option', { value: '' }, 'Toutes'),
                ...['critical', 'warning', 'info'].map((s) => h('option', { value: s, selected: state.severity === s }, severityLabel(s))),
              ),
            ),
            h(
              'div',
              { class: 'field' },
              h('label', { class: 'field__label', for: 'notif-text' }, 'Texte'),
              h('input', {
                class: 'input',
                id: 'notif-text',
                type: 'search',
                value: state.text,
                autocomplete: 'off',
                onChange: (e) => ((state.text = e.target.value), load()),
              }),
            ),
          ),
          h(
            'label',
            { class: 'checkbox' },
            h('input', { type: 'checkbox', checked: state.unreadOnly, onChange: (e) => ((state.unreadOnly = e.target.checked), load()) }),
            ' Non lues seulement',
          ),
        );
        const unread = r.items.filter((i) => !i.read);
        replace(
          body,
          form,
          h('p', { role: 'status', 'data-role': 'unread-count' }, `${r.counts.unread} non lue(s) sur ${r.counts.total}.`),
          r.unavailable.length
            ? alert({ level: 'warning', message: `Sources indisponibles : ${r.unavailable.map(labelOf).join(', ')}.` })
            : null,
          unread.length
            ? button({
                label: 'Tout marquer comme lu',
                onClick: async () => (await notifications.markRead(unread.map((i) => i.id)), onChanged?.(), load()),
                attrs: { 'data-action': 'mark-all-read' },
              })
            : null,
          table({
            caption: 'Notifications',
            emptyText: 'Aucune notification pour ces critères.',
            rows: r.items,
            columns: [
              { key: 'severity', label: 'Importance', render: (n) => badge({ label: severityLabel(n.severity), tone: TONE[n.severity] }) },
              {
                key: 'title',
                label: 'Notification',
                render: (n) =>
                  h(
                    'span',
                    {},
                    n.read ? n.title : h('strong', {}, n.title),
                    h('br'),
                    h('span', { class: 'muted' }, n.message),
                    n.route ? [h('br'), h('a', { href: hrefOf(n.route), 'aria-label': `Ouvrir : ${n.title}` }, 'Ouvrir')] : null,
                  ),
              },
              { key: 'category', label: 'Catégorie', render: (n) => labelOf(n.category) },
              { key: 'date', label: 'Date', render: (n) => formatDate(n.date) },
              {
                key: 'read',
                label: 'État',
                render: (n) => badge({ label: n.read ? 'Lue' : 'Non lue', tone: n.read ? 'neutral' : 'info' }),
              },
              {
                key: 'actions',
                label: 'Action',
                render: (n) =>
                  n.read
                    ? '—'
                    : button({
                        label: 'Marquer comme lue',
                        variant: 'ghost',
                        attrs: { 'aria-label': `Marquer comme lue : ${n.title}`, 'data-action': 'mark-read' },
                        onClick: async () => (await notifications.markRead([n.id]), onChanged?.(), load()),
                      }),
              },
            ],
          }),
          h(
            'details',
            { class: 'card' },
            h('summary', {}, 'Préférences de notification'),
            h(
              'form',
              {
                class: 'stack',
                'aria-label': 'Préférences de notification',
                onSubmit: async (e) => {
                  e.preventDefault();
                  try {
                    await notifications.setMuted(prefs.filter((p) => !e.target.elements[p.code].checked).map((p) => p.code));
                    notify('success', 'Préférences enregistrées sur ce poste.');
                    onChanged?.();
                    await load();
                  } catch (error) {
                    notify('error', toUserMessage(error));
                  }
                },
              },
              h('p', { class: 'field__hint' }, 'Les catégories décochées ne sont ni affichées ni comptées. Ce réglage reste sur ce poste.'),
              ...prefs.map((p) =>
                h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: p.code, checked: p.enabled }), ` ${p.label}`),
              ),
              button({ label: 'Enregistrer les préférences', variant: 'primary', type: 'submit', attrs: { 'data-action': 'save-prefs' } }),
            ),
          ),
        );
      } catch (error) {
        replace(body, alert({ level: 'error', message: toUserMessage(error) }));
      }
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Notifications'), body);
  };
}
