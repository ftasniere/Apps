/**
 * Routeur par hash (`#/chemin`) : fonctionne en `file://` sans serveur.
 * Route : { path, title, permission?, render(ctx) -> Node, guard?(ctx) -> string|void }
 * Une garde qui retourne un chemin redirige vers celui-ci.
 */
const APP_NAME = 'ProjetFlow';
const MAX_REDIRECTS = 5;

export function compile(path) {
  const names = [];
  const source = path
    .split('/')
    .map((seg) => {
      if (seg.startsWith(':')) {
        names.push(seg.slice(1));
        return '([^/]+)';
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { names, regex: new RegExp(`^${source}$`) };
}

/** Cherche la route qui correspond à un chemin (même règle que le routeur) ; `null` sans correspondance. */
export function matchRoute(routes, path) {
  for (const route of routes) {
    const { names, regex } = compile(route.path);
    const m = regex.exec(path);
    if (m) return { route, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

export function createRouter({ routes, outlet, notFound, win = window }) {
  const table = routes.map((route) => ({ route, ...compile(route.path) }));
  const listeners = new Set();
  let currentRoute = null;
  let lastHash = null;
  let running = false;

  const readPath = () => {
    const raw = win.location.hash.replace(/^#/, '');
    return raw === '' ? '/' : raw.split('?')[0];
  };
  /** Paramètres de requête (`#/recherche?q=risque&types=risk,task`) : texte seulement, jamais interprété. */
  const readQuery = () => {
    const raw = win.location.hash.replace(/^#/, '');
    const at = raw.indexOf('?');
    if (at === -1) return {};
    const out = {};
    for (const [key, value] of new URLSearchParams(raw.slice(at + 1))) if (!(key in out) && key !== '__proto__') out[key] = value;
    return out;
  };

  function match(path) {
    for (const entry of table) {
      const m = entry.regex.exec(path);
      if (m) {
        const params = Object.fromEntries(entry.names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
        return { route: entry.route, params };
      }
    }
    return { route: { path: '*', ...notFound }, params: {} };
  }

  function resolve(redirects = 0) {
    const hash = win.location.hash;
    if (hash === lastHash && currentRoute) return;
    lastHash = hash;
    const path = readPath();
    const { route, params } = match(path);
    const query = readQuery();
    const ctx = { path, params, query, navigate };

    if (route.guard && redirects < MAX_REDIRECTS) {
      const target = route.guard(ctx);
      if (typeof target === 'string') {
        win.location.hash = `#${target}`;
        lastHash = null;
        return resolve(redirects + 1);
      }
    }

    currentRoute = { path: route.path, title: route.title, permission: route.permission, params, query, location: path };
    outlet.replaceChildren(route.render(ctx));
    win.document.title = `${route.title} – ${APP_NAME}`;
    for (const listener of [...listeners]) listener(currentRoute);
  }

  const onHashChange = () => resolve();

  function navigate(path) {
    win.location.hash = `#${path}`;
    resolve();
  }

  return {
    navigate,
    routes: () => routes,
    current: () => currentRoute,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Réaffiche la route courante (ex. après un changement de profil : droits et boutons à jour). */
    refresh() {
      if (!running || !currentRoute) return;
      lastHash = null;
      resolve();
    },
    start() {
      if (running) return;
      running = true;
      win.addEventListener('hashchange', onHashChange);
      resolve();
    },
    stop() {
      running = false;
      win.removeEventListener('hashchange', onHashChange);
    },
  };
}
