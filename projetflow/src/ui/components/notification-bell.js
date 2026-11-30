/**
 * Cloche de notifications de l'en-tête : compteur de non lues (texte accessible, pas seulement un badge), panneau des plus
 * récentes, « Tout marquer comme lu », lien vers la page complète. Le compteur est relu à chaque changement de page (au plus
 * toutes les 5 secondes) et sur changement des données ; une source illisible n'affiche rien plutôt qu'une erreur.
 */
import { h, replace, uniqueId } from '../../core/dom.js';
import { button } from './button.js';
import { icon } from '../icons/icons.js';

const LATEST = 8;
const THROTTLE_MS = 5000;

export function notificationBell({ notifications, router, now = Date.now, doc = document, debounceMs = 300 }) {
  const panelId = uniqueId('bell-panel');
  const count = h('span', { class: 'bell__count', 'aria-hidden': 'true', hidden: true });
  const trigger = h(
    'button',
    {
      type: 'button',
      class: 'btn btn--secondary bell',
      'aria-expanded': 'false',
      'aria-controls': panelId,
      'aria-label': 'Notifications',
      'data-action': 'open-notifications',
      onClick: () => (isOpen() ? close(true) : open()),
    },
    icon('cloche'),
    count,
  );
  const panel = h('div', { class: 'bell__panel', id: panelId, role: 'region', 'aria-label': 'Dernières notifications', hidden: true });
  const element = h('div', { class: 'bell-wrap' }, trigger, panel);
  let last = 0;
  let busy = false;

  const isOpen = () => !panel.hidden;
  function close(refocus = false) {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('click', outside, true);
    if (refocus) trigger.focus();
  }
  const outside = (event) => {
    if (!element.contains(event.target)) close();
  };
  async function open() {
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    doc.addEventListener('click', outside, true);
    await paintPanel();
  }

  async function paintPanel() {
    try {
      const { items, counts } = await notifications.list();
      const latest = items.slice(0, LATEST);
      replace(
        panel,
        h('p', { role: 'status', class: 'muted' }, `${counts.unread} non lue(s) sur ${counts.total}.`),
        latest.length
          ? h(
              'ul',
              { class: 'bell__list' },
              ...latest.map((i) =>
                h(
                  'li',
                  { class: `bell__item${i.read ? '' : ' bell__item--unread'}` },
                  i.route
                    ? h(
                        'a',
                        {
                          href: `#${i.route.path}${i.route.focus ? `?focus=${encodeURIComponent(i.route.focus)}` : ''}`,
                          onClick: async () => {
                            await notifications.markRead([i.id]).catch(() => {});
                            close();
                            refresh(true);
                          },
                        },
                        h('strong', {}, i.title),
                      )
                    : h('strong', {}, i.title),
                  h('span', { class: 'muted' }, ` ${i.message}`),
                ),
              ),
            )
          : h('p', { class: 'empty' }, 'Aucune notification.'),
        h(
          'div',
          { class: 'toolbar' },
          counts.unread
            ? button({
                label: 'Tout marquer comme lu',
                onClick: async () => {
                  await notifications.markAllRead();
                  await refresh(true);
                  await paintPanel();
                },
                attrs: { 'data-action': 'mark-all-read' },
              })
            : null,
          h('a', { class: 'btn btn--secondary', href: '#/notifications', onClick: () => close() }, 'Voir toutes les notifications'),
        ),
      );
    } catch {
      replace(panel, h('p', { class: 'empty' }, 'Notifications indisponibles pour le moment.'));
    }
  }

  async function refresh(force = false) {
    if (busy || (!force && now() - last < THROTTLE_MS)) return;
    busy = true;
    try {
      const { unread, critical } = await notifications.unreadCount();
      last = now();
      count.textContent = unread > 99 ? '99+' : String(unread);
      count.hidden = unread === 0;
      count.classList.toggle('bell__count--critical', critical > 0);
      trigger.setAttribute(
        'aria-label',
        unread
          ? `Notifications : ${unread} non lue(s)${critical ? `, dont ${critical} critique(s)` : ''}`
          : 'Notifications : aucune non lue',
      );
    } catch {
      count.hidden = true;
      trigger.setAttribute('aria-label', 'Notifications');
    } finally {
      busy = false;
    }
  }
  let timer = null;
  /** Relecture différée après un changement de données (regroupe les rafales d'événements de synchronisation). */
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => ((timer = null), refresh(true)), debounceMs);
    timer.unref?.();
  };
  element.addEventListener('keydown', (e) => e.key === 'Escape' && isOpen() && close(true));
  router.onChange(() => {
    if (isOpen()) close();
    refresh();
  });
  return { element, refresh, schedule, close };
}
