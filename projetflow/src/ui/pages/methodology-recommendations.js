/** Recommandations par projet (choix du projet) ou par contexte ponctuel (phase, risque, décision, jalon, clôture). */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from '../components/button.js';
import { selectField } from '../components/governance-fields.js';
import { methodsNav } from '../components/methodology-ui.js';
import { recommendationList, recommendationsForProject } from '../components/methodology-recommendations.js';
import { CONTEXTS } from '../../modules/methodology/methodology-rules.js';
import { dataError, loadingBlock } from './page-helpers.js';

export function createMethodologyRecommendationsPage({ methods, auth, notifier }) {
  return function render() {
    const notify = (level, message) => notifier.notify({ level, message });
    const host = h('div', { class: 'stack' }, loadingBlock());
    const results = h('div', { class: 'stack', 'data-role': 'results' });
    (async () => {
      try {
        const dir = await methods.cards.directory();
        const form = h(
          'form',
          {
            class: 'toolbar',
            'aria-label': 'Choisir un projet',
            onSubmit: (event) => {
              event.preventDefault();
              if (form.elements.projectId.value)
                replace(results, recommendationsForProject({ methods, auth, notify, projectId: form.elements.projectId.value }));
            },
          },
          selectField({
            label: 'Projet',
            name: 'projectId',
            options: dir.projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
            empty: 'Choisir un projet…',
          }),
          button({ label: 'Recommander', variant: 'primary', type: 'submit', attrs: { 'data-action': 'recommend' } }),
        );
        const context = h(
          'form',
          {
            class: 'toolbar',
            'aria-label': 'Choisir un contexte',
            onSubmit: async (event) => {
              event.preventDefault();
              try {
                const reco = await methods.recommendations.forContext(context.elements.context.value, {
                  title: context.elements.title.value,
                });
                replace(results, recommendationList({ methods, auth, notify, projectId: null, reco }));
              } catch (error) {
                notify('error', toUserMessage(error));
              }
            },
          },
          selectField({
            label: 'Contexte',
            name: 'context',
            options: CONTEXTS.map((c) => ({ value: c.code, label: c.label })),
            value: 'phase',
          }),
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label', for: 'reco-title' }, 'Sujet (risque, décision…)'),
            h('input', { class: 'input', id: 'reco-title', name: 'title', autocomplete: 'off' }),
          ),
          button({ label: 'Recommander', type: 'submit', attrs: { 'data-action': 'recommend-context' } }),
        );
        replace(
          host,
          methodsNav('/methodes/recommandations', auth),
          h('h1', {}, 'Méthodes recommandées'),
          h('h2', {}, 'Pour un projet'),
          form,
          h('h2', {}, 'Pour un contexte'),
          context,
          results,
        );
      } catch (error) {
        replace(host, dataError(error));
      }
    })();
    return host;
  };
}
