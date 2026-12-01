/** Système de notifications (toasts) découplé de l'interface. */
export const LEVELS = ['info', 'success', 'warning', 'error'];

export function createNotifier({ autoDismissMs = 6000 } = {}) {
  let items = [];
  let seq = 0;
  const listeners = new Set();
  const emit = () => listeners.forEach((l) => l(items));

  function dismiss(id) {
    const before = items.length;
    items = items.filter((n) => n.id !== id);
    if (items.length !== before) emit();
  }

  return {
    list: () => items,
    notify({ level = 'info', message, title }) {
      seq += 1;
      const id = `n${seq}`;
      const safeLevel = LEVELS.includes(level) ? level : 'info';
      items = [...items, { id, level: safeLevel, message: String(message), title }];
      emit();
      // Les erreurs restent affichées jusqu'à fermeture explicite.
      if (autoDismissMs > 0 && safeLevel !== 'error') setTimeout(() => dismiss(id), autoDismissMs);
      return id;
    },
    dismiss,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
