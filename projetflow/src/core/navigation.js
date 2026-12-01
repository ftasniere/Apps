/**
 * Navigation (fonctions PURES, sans interface) : regroupement du menu et fil d'Ariane. Le menu est une liste d'entrées
 * `{ path, label, group?, permission?, module? }` ; la visibilité dépend des droits et des modules actifs (confort : la protection
 * réelle est dans les gardes de route et les services).
 */
import { matchRoute } from './router.js';

export const NAV_GROUPS = Object.freeze([
  { id: 'pilotage', label: 'Pilotage' },
  { id: 'collaboration', label: 'Collaboration' },
  { id: 'parametrage', label: 'Paramétrage' },
]);

/** Entrée visible pour le profil : droit accordé et module (s'il y en a un) activé. */
export const isVisible = (item, { can = () => true, enabled = () => true } = {}) =>
  (!item.permission || can(item.permission)) && (!item.module || enabled(item.module));

/** Regroupe les entrées (ordre des groupes puis ordre d'origine) ; une entrée sans groupe reste en tête, hors groupe. */
export function groupMenu(items) {
  const top = items.filter((i) => !i.group);
  const groups = NAV_GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.group === g.id) })).filter((g) => g.items.length);
  return { top, groups };
}

/** Entrée active : la plus précise (chemin le plus long) qui correspond à l'emplacement courant. */
export function activeItem(items, location) {
  const matching = items.filter((i) => i.path === location || (i.path !== '/' && location.startsWith(`${i.path}/`)));
  return matching.sort((a, b) => b.path.length - a.path.length)[0] ?? null;
}

/**
 * Fil d'Ariane d'un emplacement : « Accueil » puis chaque préfixe qui correspond à une route (titre de la route, ou libellé
 * fourni pour un objet précis : `labels['/projets/prj_1'] = 'Refonte du portail'`). Le dernier élément est la page courante.
 */
export function breadcrumbs(location, routes, labels = {}) {
  const segments = location.split('/').filter(Boolean);
  const crumbs = [{ path: '/', label: 'Accueil' }];
  for (let i = 1; i <= segments.length; i += 1) {
    const path = `/${segments.slice(0, i).join('/')}`;
    const hit = matchRoute(routes, path);
    if (!hit || hit.route.path === '/') continue;
    const label = labels[path] ?? hit.route.title;
    if (label && label !== crumbs.at(-1).label) crumbs.push({ path, label });
  }
  return crumbs.map((c, i) => ({ ...c, current: i === crumbs.length - 1 }));
}
