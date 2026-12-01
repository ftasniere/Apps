/**
 * Mise en évidence d'un objet ouvert depuis la recherche, une notification ou un lien (`?focus=type:id`) : l'élément portant
 * `data-entity="type:id"` (ou `data-risk`, `data-decision`, `data-task-id`) reçoit le focus, défile en vue et est entouré.
 * La page se remplit de façon asynchrone : on observe le DOM brièvement, puis on s'arrête (jamais de boucle).
 */
const WAIT_MS = 4000;

const selectorsFor = (focus) => {
  const [type, id] = String(focus).split(':');
  const safe = (v) => String(v ?? '').replace(/["\\]/g, '');
  const entity = `[data-entity="${safe(focus)}"]`;
  const legacy = { risk: `[data-risk="${safe(id)}"]`, decision: `[data-decision="${safe(id)}"]`, task: `[data-task-id="${safe(id)}"]` }[
    type
  ];
  return [entity, legacy].filter(Boolean).join(',');
};

export function watchFocus(outlet, focus, { doc = document, timeout = WAIT_MS } = {}) {
  outlet.querySelectorAll('.is-focused').forEach((e) => e.classList.remove('is-focused'));
  if (!focus || !String(focus).includes(':')) return () => {};
  const selector = selectorsFor(focus);
  let done = false;
  let observer = null;
  let timer = null;
  const stop = () => {
    done = true;
    observer?.disconnect();
    if (timer) clearTimeout(timer);
  };
  const apply = () => {
    if (done) return true;
    const target = outlet.querySelector(selector);
    if (!target) return false;
    target.classList.add('is-focused');
    if (!target.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName))
      target.setAttribute('tabindex', '-1');
    target.scrollIntoView?.({ block: 'center' });
    target.focus?.({ preventScroll: true });
    stop();
    return true;
  };
  if (apply()) return stop;
  observer = new (doc.defaultView?.MutationObserver ?? MutationObserver)(() => apply());
  observer.observe(outlet, { childList: true, subtree: true });
  timer = setTimeout(stop, timeout);
  timer.unref?.();
  return stop;
}
