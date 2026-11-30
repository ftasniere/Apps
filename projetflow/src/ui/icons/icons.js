/**
 * Bibliothèque de pictogrammes SVG inline (grille 24x24, trait currentColor).
 * - Décoratif (défaut) : aria-hidden="true".
 * - Porteur de sens : passer `title` -> role="img" + <title> relié par aria-labelledby.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';

const PATHS = {
  accueil: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  portefeuille: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2"/><path d="M3 13h18"/>',
  projet: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  planning: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 14h3M13 14h3M8 17h3"/>',
  gantt:
    '<path d="M3 4v16h18"/><rect x="6" y="6" width="7" height="3" rx="1"/><rect x="9" y="11" width="8" height="3" rx="1"/><rect x="13" y="16" width="6" height="3" rx="1"/>',
  pert: '<rect x="3" y="4" width="6" height="5" rx="1"/><rect x="15" y="4" width="6" height="5" rx="1"/><rect x="9" y="15" width="6" height="5" rx="1"/><path d="M9 6.5h6M6 9v3l6 3M18 9v3l-6 3"/>',
  taches: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
  risque: '<path d="M12 3l10 18H2z"/><path d="M12 10v5"/><path d="M12 18h.01"/>',
  budget:
    '<circle cx="12" cy="12" r="9"/><path d="M15 9.5C14.5 8.5 13.4 8 12 8c-1.7 0-3 .9-3 2.2 0 3 6 1.5 6 4.3 0 1.3-1.3 2.2-3 2.2-1.4 0-2.6-.5-3-1.7"/><path d="M12 6v2M12 16v2"/>',
  ressources:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.3c2 .7 3.5 2.6 3.5 5.7"/>',
  documents: '<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>',
  decision: '<path d="M12 3v6"/><path d="M12 9l-7 5v4M12 9l7 5v4"/><path d="M3 18l2 3 2-3M17 18l2 3 2-3"/>',
  parametres:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  profil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  nuage: '<path d="M7 18a4.5 4.5 0 01-.6-8.96A6 6 0 0118 10.5 3.8 3.8 0 0117.5 18z"/>',
  cadenas: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/><path d="M12 15v2"/>',
  export: '<path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5"/>',
  recherche: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  cloche: '<path d="M6 17V11a6 6 0 0112 0v6l2 2H4z"/><path d="M10 21a2 2 0 004 0"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  etoile: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  'etoile-pleine': '<path fill="currentColor" d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  grille:
    '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  liste: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  lien: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  historique: '<path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  signature: '<path d="M3 17c2-4 3-8 5-8s1 6 3 6 2-4 4-4 2 3 4 3"/><path d="M3 21h18"/>',
};

export const ICON_NAMES = Object.freeze(Object.keys(PATHS));

let seq = 0;

/**
 * @param {string} name
 * @param {{ title?: string, size?: number, class?: string }} [options]
 * @returns {SVGSVGElement}
 */
export function icon(name, { title, size = 20, class: className = 'icon' } = {}) {
  const paths = PATHS[name];
  if (!paths) throw new Error(`Icône inconnue : « ${name} »`);

  const template = document.createElement('template');
  template.innerHTML = `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const svg = template.content.firstElementChild;
  svg.setAttribute('class', className);
  svg.dataset.icon = name;

  if (title) {
    seq += 1;
    const titleEl = document.createElementNS(SVG_NS, 'title');
    titleEl.id = `pf-icon-title-${seq}`;
    titleEl.textContent = title;
    svg.prepend(titleEl);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-labelledby', titleEl.id);
  } else {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
  }
  return svg;
}
