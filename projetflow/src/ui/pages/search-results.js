/** Résultats de la recherche globale : filtres par type (dans l'URL), termes en évidence (texte, jamais du HTML), ouverture directe. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { formatDate, loadingBlock } from './page-helpers.js';

const PAGE = 30;
const segments = (list) => list.map((s) => (s.hit ? h('mark', {}, s.text) : s.text));
export const hrefOf = (route) => `#${route.path}${route.focus ? `?focus=${encodeURIComponent(route.focus)}` : ''}`;

export function createSearchResultsPage({ search, router }) {
  return function render(ctx = { query: {} }) {
    const q = (ctx.query?.q ?? '').trim();
    const types = (ctx.query?.types ?? '').split(',').filter(Boolean);
    let limit = PAGE;
    const go = (nextTypes) =>
      router.navigate(
        `/recherche?q=${encodeURIComponent(q)}${nextTypes.length ? `&types=${encodeURIComponent(nextTypes.join(','))}` : ''}`,
      );
    const input = h('input', { class: 'input', type: 'search', name: 'q', id: 'search-page-input', value: q, autocomplete: 'off' });
    const form = h(
      'form',
      {
        class: 'toolbar',
        role: 'search',
        'aria-label': 'Recherche',
        onSubmit: (event) => {
          event.preventDefault();
          if (input.value.trim()) router.navigate(`/recherche?q=${encodeURIComponent(input.value.trim())}`);
        },
      },
      h('label', { class: 'visually-hidden', for: 'search-page-input' }, 'Termes recherchés'),
      input,
      button({ label: 'Rechercher', variant: 'primary', type: 'submit', attrs: { 'data-action': 'search' } }),
    );
    const filters = h('div', { 'data-role': 'type-filters' });
    const status = h('p', { role: 'status', 'data-role': 'result-count' });
    const results = h('div', { 'data-role': 'results' }, q ? loadingBlock() : null);

    async function load() {
      if (!q) {
        replace(
          results,
          h('p', { class: 'empty' }, 'Saisissez au moins 2 caractères. Opérateurs : ET, OU, -exclusion, « expression exacte ».'),
        );
        return;
      }
      try {
        const r = await search.search(q, { types, limit });
        if (r.tooShort) {
          status.textContent = '';
          replace(results, alert({ level: 'info', message: 'Saisissez au moins 2 caractères.' }));
          return;
        }
        status.textContent = `${r.total} résultat(s) pour « ${q} ».`;
        replace(
          filters,
          h(
            'fieldset',
            { class: 'field' },
            h('legend', { class: 'field__label' }, 'Types d’objets'),
            h(
              'div',
              { class: 'checklist' },
              ...search.types.map((t) =>
                h(
                  'label',
                  { class: 'checkbox' },
                  h('input', {
                    type: 'checkbox',
                    name: `type.${t.code}`,
                    checked: types.includes(t.code),
                    onChange: (e) => go(e.target.checked ? [...types, t.code] : types.filter((x) => x !== t.code)),
                  }),
                  ` ${t.label} (${r.counts[t.code] ?? 0})`,
                ),
              ),
            ),
            types.length
              ? button({ label: 'Tous les types', variant: 'ghost', onClick: () => go([]), attrs: { 'data-action': 'all-types' } })
              : null,
          ),
        );
        replace(
          results,
          r.unavailable.length ? alert({ level: 'warning', message: `Sources indisponibles : ${r.unavailable.join(', ')}.` }) : null,
          r.items.length
            ? h(
                'ul',
                { class: 'search-results', 'aria-label': 'Résultats' },
                ...r.items.map((i) =>
                  h(
                    'li',
                    { class: 'search-result', 'data-entity': `${i.type}:${i.id}` },
                    h(
                      'div',
                      { class: 'toolbar' },
                      badge({ label: i.typeLabel, tone: 'info' }),
                      h('a', { href: hrefOf(i.route), class: 'search-result__title' }, ...segments(i.titleSegments)),
                    ),
                    h(
                      'p',
                      { class: 'muted' },
                      [
                        i.projectLabel,
                        i.phase ? `Phase : ${i.phaseLabel}` : null,
                        i.status ? `Statut : ${i.statusLabel}` : null,
                        i.date ? formatDate(i.date) : null,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    ),
                    i.snippetSegments.length ? h('p', {}, ...segments(i.snippetSegments)) : null,
                  ),
                ),
              )
            : h('p', { class: 'empty', 'data-role': 'empty' }, 'Aucun résultat. Essayez d’autres termes ou retirez un filtre de type.'),
          r.items.length < r.total
            ? button({
                label: `Afficher plus (${r.total - r.items.length} restant(s))`,
                onClick: () => ((limit += PAGE), load()),
                attrs: { 'data-action': 'more' },
              })
            : null,
        );
      } catch (error) {
        replace(results, alert({ level: 'error', message: toUserMessage(error) }));
      }
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Recherche'), form, filters, status, results);
  };
}
