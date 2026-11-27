import { h, uniqueId } from '../../core/dom.js';
import { button } from './button.js';

/**
 * Modale basée sur <dialog> (focus piégé et Échap gérés par le navigateur).
 * @returns {{ element: HTMLDialogElement, open: () => void, close: () => void }}
 */
export function modal({ title, children = [], onClose }) {
  const titleId = uniqueId('modal-title');
  const element = h(
    'dialog',
    { class: 'modal', 'aria-labelledby': titleId },
    h(
      'div',
      { class: 'modal__header' },
      h('h2', { class: 'modal__title', id: titleId }, title),
      button({ label: 'Fermer', variant: 'ghost', attrs: { 'aria-label': 'Fermer la fenêtre' }, onClick: () => close() }),
    ),
    h('div', { class: 'modal__body' }, ...children),
  );

  function close() {
    if (element.open && typeof element.close === 'function') element.close();
    element.remove();
    onClose?.();
  }

  // Échap (événement cancel) et clic sur l'arrière-plan.
  element.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  element.addEventListener('click', (e) => {
    if (e.target === element) close();
  });

  return {
    element,
    open() {
      document.body.append(element);
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
    },
    close,
  };
}
