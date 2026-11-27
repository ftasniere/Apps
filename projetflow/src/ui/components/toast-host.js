import { h } from '../../core/dom.js';
import { alert } from './alert.js';

/** Région live affichant les notifications du `notifier`. */
export function toastHost(notifier) {
  const host = h('div', { class: 'toast-host', 'aria-live': 'polite', 'aria-atomic': 'false' });
  const paint = (items) =>
    host.replaceChildren(
      ...items.map((n) => alert({ level: n.level, title: n.title, message: n.message, onDismiss: () => notifier.dismiss(n.id) })),
    );
  paint(notifier.list());
  notifier.subscribe(paint);
  return host;
}
