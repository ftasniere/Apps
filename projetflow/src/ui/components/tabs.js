import { h, uniqueId } from '../../core/dom.js';

/**
 * Onglets ARIA (flèches gauche/droite, Début/Fin).
 * @param {{ label: string, items: { id: string, label: string, content: Node|string }[], selected?: string }} options
 */
export function tabs({ label, items, selected = items[0]?.id }) {
  const base = uniqueId('tabs');
  const triggers = [];
  const panels = [];

  const select = (id, focus = false) => {
    items.forEach((item, i) => {
      const on = item.id === id;
      triggers[i].setAttribute('aria-selected', String(on));
      triggers[i].tabIndex = on ? 0 : -1;
      panels[i].hidden = !on;
      if (on && focus) triggers[i].focus();
    });
  };

  items.forEach((item, i) => {
    triggers.push(
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'tabs__tab',
          id: `${base}-tab-${item.id}`,
          'aria-controls': `${base}-panel-${item.id}`,
          onClick: () => select(item.id),
          onKeydown: (e) => {
            const move = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
            if (move === undefined) return;
            e.preventDefault();
            select(items[(move + items.length) % items.length].id, true);
          },
        },
        item.label,
      ),
    );
    panels.push(
      h(
        'div',
        {
          role: 'tabpanel',
          class: 'tabs__panel',
          id: `${base}-panel-${item.id}`,
          'aria-labelledby': `${base}-tab-${item.id}`,
          tabindex: '0',
        },
        item.content,
      ),
    );
  });

  select(selected);
  return h('div', { class: 'tabs' }, h('div', { class: 'tabs__list', role: 'tablist', 'aria-label': label }, ...triggers), ...panels);
}
