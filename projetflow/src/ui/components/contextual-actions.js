/**
 * Action contextuelle « Liens et méthodes » : ouvre un panneau avec les objets liés à un risque, une décision, une tâche, un jalon,
 * une réunion, une météo… (documents, communications, réunions, décisions, risques, fiches méthode) et les méthodes recommandées.
 * Les relations sont calculées à l'ouverture (références par identifiant) ; chaque lien ouvre directement l'objet.
 */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { statusLabel } from '../../modules/search/search-labels.js';
import { alert } from './alert.js';
import { button } from './button.js';
import { modal } from './modal.js';
import { recommendationPanel } from './recommendation-panel.js';
import { loadingBlock } from '../pages/page-helpers.js';
import { hrefOf } from '../pages/search-results.js';

export const GROUP_LABELS = Object.freeze({
  documents: 'Documents',
  communications: 'Communications',
  meetings: 'Réunions',
  decisions: 'Décisions',
  risks: 'Risques',
  tasks: 'Tâches',
  milestones: 'Jalons',
  changes: 'Demandes de changement',
  committees: 'Comités de pilotage',
  weathers: 'Météos',
  methods: 'Fiches méthode',
});

/** Objets liés, groupés par type ; les liens « via » indiquent le document ou la communication qui relie les deux objets. */
export function relatedPanel({ groups, shortcuts = [], onNavigate }) {
  const filled = Object.entries(groups).filter(([, list]) => list.length);
  if (!filled.length && !shortcuts.length) return h('p', { class: 'empty', 'data-role': 'no-links' }, 'Aucun objet lié pour le moment.');
  return h(
    'div',
    { class: 'stack', 'data-role': 'related' },
    shortcuts.length
      ? h(
          'ul',
          { class: 'list', 'aria-label': 'Raccourcis' },
          ...shortcuts.map((x) => h('li', {}, h('a', { href: hrefOf(x.route), onClick: onNavigate }, x.label))),
        )
      : null,
    ...filled.map(([group, list]) =>
      h(
        'section',
        { 'aria-label': GROUP_LABELS[group] ?? group },
        h('h3', {}, `${GROUP_LABELS[group] ?? group} (${list.length})`),
        h(
          'ul',
          { class: 'list' },
          ...list.map((i) =>
            h(
              'li',
              { 'data-entity': `${i.type}:${i.id}` },
              h('a', { href: hrefOf(i.route), onClick: onNavigate }, i.label),
              i.status ? ` — ${statusLabel(i.type, i.status)}` : '',
              i.relation === 'via' ? h('span', { class: 'muted' }, ` (via « ${i.via} »)`) : null,
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * @param {{ entityLinks: object, methods?: object, auth: object, notifier: object, type: string, id: string, projectId?: string, label: string }} options
 * @returns {HTMLButtonElement}
 */
export function contextualActions({ entityLinks, methods = null, auth, notifier, type, id, projectId = null, label }) {
  const notify = (level, message) => notifier.notify({ level, message });
  return button({
    label: 'Liens et méthodes',
    variant: 'ghost',
    attrs: { 'data-action': 'open-links', 'aria-label': `Liens et méthodes : ${label}`, 'data-entity-trigger': `${type}:${id}` },
    onClick: async () => {
      const body = h('div', { class: 'stack' }, loadingBlock());
      const dialog = modal({ title: `Liens et méthodes — ${label}`, children: [body] });
      dialog.open();
      try {
        const r = await entityLinks.related(type, id, { projectId });
        replace(
          body,
          relatedPanel({ groups: r.groups, shortcuts: r.shortcuts, onNavigate: () => dialog.close() }),
          methods ? recommendationPanel({ items: r.recommended, methods, auth, notify, projectId, reload: () => dialog.close() }) : null,
        );
      } catch (error) {
        replace(body, alert({ level: 'error', message: toUserMessage(error) }));
      }
    },
  });
}
