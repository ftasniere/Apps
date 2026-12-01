import { h } from '../../core/dom.js';

const TONE = { low: 'success', medium: 'info', high: 'warning', critical: 'danger' };

/**
 * Matrice de risques : un tableau accessible (probabilité en colonnes, impact en lignes).
 * Chaque cellule indique son score et son niveau en texte, puis les risques qui s'y trouvent.
 */
export function riskMatrix({ matrix, cells }) {
  const cell = (impact, probability) => cells.find((c) => c.impact === impact && c.probability === probability);
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table risk-matrix', 'data-role': 'risk-matrix' },
      h('caption', {}, 'Matrice des risques ouverts : probabilité (colonnes) × impact (lignes)'),
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', { scope: 'col' }, 'Impact \\ Probabilité'),
          ...matrix.probability.map((p) => h('th', { scope: 'col' }, `${p.level} – ${p.label}`)),
        ),
      ),
      h(
        'tbody',
        {},
        ...[...matrix.impact].reverse().map((i) =>
          h(
            'tr',
            {},
            h('th', { scope: 'row' }, `${i.level} – ${i.label}`),
            ...matrix.probability.map((p) => {
              const c = cell(i.level, p.level);
              return h(
                'td',
                { class: `risk-matrix__cell risk-matrix__cell--${TONE[c.level.code] ?? 'neutral'}`, 'data-cell': `${p.level}-${i.level}` },
                h('strong', {}, `${c.score} · ${c.level.label}`),
                c.risks.length ? h('ul', {}, ...c.risks.map((r) => h('li', {}, r.title))) : null,
              );
            }),
          ),
        ),
      ),
    ),
  );
}
