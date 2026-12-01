import { h, uniqueId } from '../../core/dom.js';
import { button } from './button.js';

/**
 * Modale basée sur <dialog> (focus piégé et Échap gérés par le navigateur).
 * `dismissible: false` : ni Échap, ni clic extérieur, ni bouton Fermer (étape obligatoire).
 * @returns {{ element: HTMLDialogElement, open: () => void, close: () => void }}
 */
export function modal({ title, children = [], onClose, dismissible = true }) {
  const titleId = uniqueId('modal-title');
  const element = h(
    'dialog',
    { class: 'modal', 'aria-labelledby': titleId },
    h(
      'div',
      { class: 'modal__header' },
      h('h2', { class: 'modal__title', id: titleId }, title),
      dismissible
        ? button({
            label: 'Fermer',
            variant: 'ghost',
            attrs: { 'aria-label': 'Fermer la fenêtre', 'data-action': 'close' },
            onClick: () => close(),
          })
        : null,
    ),
    h('div', { class: 'modal__body' }, ...children),
  );

  let opener = null;

  function close() {
    if (element.open && typeof element.close === 'function') element.close();
    element.remove();
    onClose?.();
    // Restitue le focus à l'élément qui a ouvert la modale (si toujours présent).
    if (opener?.isConnected) opener.focus();
  }

  // Échap (événement cancel) et clic sur l'arrière-plan.
  element.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (dismissible) close();
  });
  element.addEventListener('click', (e) => {
    if (dismissible && e.target === element) close();
  });

  return {
    element,
    open() {
      opener = document.activeElement;
      document.body.append(element);
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
    },
    close,
  };
}
