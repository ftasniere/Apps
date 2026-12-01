/** Fil d'Ariane : « Accueil » puis les pages parentes ; la page courante est marquée `aria-current="page"` (texte, pas un lien). */
import { h, replace } from '../../core/dom.js';
import { breadcrumbs } from '../../core/navigation.js';

/**
 * @param {{ router: { routes: () => object[] }, resolveLabel?: (path: string, params: object) => Promise<string|null> }} options
 *   `resolveLabel` donne le nom d'un objet précis (ex. le projet) ; il affine le fil sans bloquer son affichage.
 */
export function breadcrumb({ router, resolveLabel }) {
  const list = h('ol', { class: 'breadcrumb__list' });
  const element = h('nav', { class: 'breadcrumb', 'aria-label': 'Fil d’Ariane' }, list);
  let ticket = 0;

  const paint = (crumbs) =>
    replace(
      list,
      ...crumbs.map((c) =>
        h(
          'li',
          { class: 'breadcrumb__item' },
          c.current ? h('span', { 'aria-current': 'page' }, c.label) : h('a', { href: `#${c.path}` }, c.label),
        ),
      ),
    );

  async function update(route) {
    const mine = (ticket += 1);
    const crumbs = breadcrumbs(route.location, router.routes());
    paint(crumbs);
    element.hidden = crumbs.length < 2;
    if (!resolveLabel) return;
    const labels = {};
    for (const c of crumbs.slice(1)) {
      try {
        const label = await resolveLabel(c.path);
        if (label) labels[c.path] = label;
      } catch {
        /* libellé d'objet indisponible : le titre de la route reste affiché */
      }
    }
    if (mine === ticket && Object.keys(labels).length) paint(breadcrumbs(route.location, router.routes(), labels));
  }
  return { element, update };
}
