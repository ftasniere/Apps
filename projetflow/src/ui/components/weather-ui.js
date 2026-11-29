/** Éléments partagés des écrans « météo » : navigation du module et sélecteur de projet. */
import { h, uniqueId } from '../../core/dom.js';

/** Navigation entre les écrans d'un projet (le lien courant est marqué par aria-current). */
export const weatherNav = (current, projectId) =>
  h(
    'nav',
    { class: 'toolbar', 'aria-label': 'Écrans de la météo' },
    ...[
      [`/meteo/${projectId}`, 'Météo du projet'],
      [`/meteo/${projectId}/historique`, 'Historique'],
      [`/meteo/${projectId}/presentation`, 'Présentation PowerPoint'],
    ].map(([path, label]) =>
      h(
        'a',
        {
          class: path === current ? 'btn btn--primary' : 'btn btn--secondary',
          href: `#${path}`,
          'aria-current': path === current ? 'page' : null,
        },
        label,
      ),
    ),
  );

/** @param {{ projects: { id: string, code: string, name: string }[], value: string, onChange: (id: string) => void }} options */
export function weatherProjectSelect({ projects, value, onChange }) {
  const id = uniqueId('wps');
  const select = h(
    'select',
    { class: 'input', id, onChange: () => onChange(select.value) },
    ...projects.map((p) => h('option', { value: p.id, selected: p.id === value }, `${p.code} — ${p.name}`)),
  );
  return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, 'Projet'), select);
}
export const frDate = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
