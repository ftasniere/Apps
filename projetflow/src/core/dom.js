/** Utilitaires DOM minimaux (aucune dépendance). */

/**
 * Crée un élément. Les attributs `on*` (fonctions) deviennent des écouteurs ;
 * `class` accepte une chaîne ; les valeurs null/false/undefined sont ignorées.
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs]
 * @param {...(Node|string|null|undefined|false)} children
 * @returns {HTMLElement}
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'class') {
      el.className = String(value);
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
  append(el, children);
  return el;
}

/** Ajoute des enfants (nœuds, chaînes ou tableaux imbriqués). */
export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

let uid = 0;
/** Identifiant unique pour relier libellés et champs (ARIA). */
export function uniqueId(prefix = 'pf') {
  uid += 1;
  return `${prefix}-${uid}`;
}

/**
 * Lie une portion d'interface à l'état : `render(valeur)` est ré-exécuté
 * uniquement quand `select(state)` change.
 * @returns {() => void} fonction de désabonnement
 */
export function bind(host, store, select, render) {
  let current = select(store.getState());
  const paint = (value) => {
    const out = render(value);
    host.replaceChildren(...(out === null || out === undefined ? [] : [out instanceof Node ? out : document.createTextNode(String(out))]));
  };
  paint(current);
  return store.subscribe((state) => {
    const next = select(state);
    if (Object.is(next, current)) return;
    current = next;
    paint(next);
  });
}

/** `parent.replaceChildren(...)` qui ignore null/undefined/false (sinon le navigateur les affiche comme le texte « null »). */
export function replace(parent, ...children) {
  parent.replaceChildren(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
}
