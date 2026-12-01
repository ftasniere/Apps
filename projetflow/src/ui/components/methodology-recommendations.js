/** Liste de recommandations (raisons toujours affichées) avec création d'une tâche ou d'un document depuis la fiche, dans le projet courant. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from './alert.js';
import { button } from './button.js';
import { governanceForm, selectField } from './governance-fields.js';
import { loadingBlock } from '../pages/page-helpers.js';

export function recommendationList({ methods, auth, notify, projectId, reco, reload }) {
  const canUse = auth.can('methodology.use');
  const createTask = (item) => async () => {
    try {
      await methods.actions.createTask(item.id, projectId);
      notify('success', 'Tâche créée depuis la méthode.');
      await reload?.();
    } catch (error) {
      notify('error', toUserMessage(error));
    }
  };
  const createDocument = (item) => async () => {
    try {
      const card = await methods.cards.get(item.id);
      const templates = (await methods.templates.list({ kind: 'document' })).filter(
        (t) => !card.linkedTemplates.length || card.linkedTemplates.includes(t.id),
      );
      if (!templates.length) return notify('info', 'Aucun modèle de document n’est associé à cette fiche.');
      governanceForm({
        title: 'Créer un document depuis un modèle',
        submitLabel: 'Créer',
        fields: [
          selectField({
            label: 'Modèle',
            name: 'templateId',
            options: templates.map((t) => ({ value: t.id, label: t.name })),
            required: true,
          }),
        ],
        onSubmit: async (v) => {
          await methods.templates.createDocument(v.templateId, { projectId, cardId: item.id });
          notify('success', 'Document créé depuis le modèle.');
          await reload?.();
        },
      });
    } catch (error) {
      notify('error', toUserMessage(error));
    }
  };
  if (!reco.items.length)
    return h(
      'p',
      { class: 'empty', 'data-role': 'empty' },
      'Aucune méthode recommandée pour le moment : la bibliothèque ne contient pas de fiche publiée correspondant aux règles.',
    );
  return h(
    'ul',
    { class: 'list', 'aria-label': 'Méthodes recommandées' },
    ...reco.items.map((item) =>
      h(
        'li',
        { class: 'card', 'data-card-id': item.id },
        h('h3', {}, h('a', { href: `#/methodes/${item.id}` }, item.title), ' ', h('span', { class: 'muted' }, item.code)),
        h('p', {}, item.shortDescription),
        h('p', { class: 'muted' }, item.categoryLabel, item.alreadyUsed ? ' — déjà utilisée dans ce projet' : ''),
        h('p', {}, h('strong', {}, 'Pourquoi : '), item.reasons.join(' ; ')),
        canUse
          ? h(
              'div',
              { class: 'toolbar' },
              button({ label: 'Créer une tâche depuis une méthode', onClick: createTask(item), attrs: { 'data-action': 'create-task' } }),
              button({
                label: 'Créer un document depuis un modèle',
                onClick: createDocument(item),
                attrs: { 'data-action': 'create-document' },
              }),
            )
          : null,
      ),
    ),
  );
}

/** Chargement + affichage pour un projet. */
export function recommendationsForProject({ methods, auth, notify, projectId }) {
  const host = h('div', { class: 'stack' }, loadingBlock());
  async function load() {
    try {
      const reco = await methods.recommendations.forProject(projectId);
      replace(
        host,
        reco.missingDocuments.length
          ? alert({
              level: 'info',
              title: 'Documents attendus',
              message: `Documents attendus pour cette phase et absents du projet : ${reco.missingDocuments.join(', ')}.`,
            })
          : null,
        recommendationList({ methods, auth, notify, projectId, reco, reload: load }),
      );
    } catch (error) {
      replace(host, alert({ level: 'error', message: toUserMessage(error) }));
    }
  }
  load();
  return host;
}
