/** Panneau « Méthodes recommandées » d'un contexte (risque, décision, jalon, tâche, projet) : raisons affichées, création depuis la méthode. */
import { h } from '../../core/dom.js';
import { recommendationList } from './methodology-recommendations.js';

export function recommendationPanel({ items, methods, auth, notify, projectId, reload }) {
  return h(
    'section',
    { class: 'stack', 'aria-label': 'Méthodes recommandées', 'data-role': 'recommendation-panel' },
    h('h3', {}, 'Méthodes recommandées'),
    items.length
      ? recommendationList({ methods, auth, notify, projectId, reco: { items }, reload })
      : h('p', { class: 'empty' }, 'Aucune méthode recommandée pour ce contexte.'),
  );
}
