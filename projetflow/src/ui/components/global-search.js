/**
 * Champ de recherche globale de l'en-tête. Validation (Entrée) : ouvre la page de résultats `#/recherche?q=…`. Le raccourci « / »
 * place le focus dans le champ (sauf pendant une saisie). Aucune requête n'est envoyée ailleurs que dans l'application.
 */
import { h } from '../../core/dom.js';
import { icon } from '../icons/icons.js';

export function globalSearch({ router, doc = document }) {
  const input = h('input', {
    class: 'input',
    type: 'search',
    name: 'q',
    id: 'global-search-input',
    autocomplete: 'off',
    placeholder: 'Rechercher (/)',
    'aria-keyshortcuts': '/',
    'aria-describedby': 'global-search-hint',
  });
  const element = h(
    'form',
    {
      class: 'global-search',
      role: 'search',
      'aria-label': 'Recherche globale',
      onSubmit: (event) => {
        event.preventDefault();
        const q = input.value.trim();
        if (q) router.navigate(`/recherche?q=${encodeURIComponent(q)}`);
      },
    },
    h('label', { class: 'visually-hidden', for: 'global-search-input' }, 'Recherche globale dans ProjetFlow'),
    h(
      'span',
      { class: 'visually-hidden', id: 'global-search-hint' },
      'Projets, tâches, risques, décisions, documents, communications, réunions et fiches méthode. Raccourci : barre oblique.',
    ),
    icon('recherche'),
    input,
  );

  const onKey = (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const t = event.target;
    if (t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)) return;
    event.preventDefault();
    input.focus();
    input.select();
  };
  doc.addEventListener('keydown', onKey);
  return {
    element,
    /** Reflète la requête courante quand on est sur la page de résultats. */
    sync: (route) => {
      if (route.location === '/recherche') input.value = route.query?.q ?? '';
    },
    destroy: () => doc.removeEventListener('keydown', onKey),
  };
}
