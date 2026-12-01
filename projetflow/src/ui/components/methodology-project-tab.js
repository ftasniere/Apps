/** Panneau « Méthodes recommandées » de la fiche projet. */
import { h } from '../../core/dom.js';
import { recommendationsForProject } from './methodology-recommendations.js';

export function methodologyProjectTab({ methods, auth, notifier, projectId }) {
  return h(
    'section',
    { class: 'stack', 'aria-label': 'Méthodes recommandées' },
    h('h2', {}, 'Méthodes recommandées'),
    h('p', { class: 'muted' }, 'Fiches publiées proposées selon la phase du projet, ses risques, ses décisions et ses documents attendus.'),
    h('div', { class: 'toolbar' }, h('a', { class: 'btn btn--secondary', href: '#/methodes' }, 'Ouvrir la bibliothèque')),
    recommendationsForProject({ methods, auth, notify: (level, message) => notifier.notify({ level, message }), projectId }),
  );
}
