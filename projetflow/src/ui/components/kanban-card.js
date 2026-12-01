import { h } from '../../core/dom.js';
import { labelOf, PRIORITIES } from '../../modules/projects/project-model.js';
import { badge } from './badge.js';

const PRIORITY_TONE = { low: 'neutral', medium: 'info', high: 'warning', critical: 'danger' };
const dateFr = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : '—');

/**
 * Carte de tâche : responsable, priorité, échéance (retard en texte), avancement, étiquettes.
 * Déplaçable à la souris (glisser-déposer) ET au clavier/tactile (liste « Déplacer vers »).
 */
export function kanbanCard({ task, assigneeName, columns, late, editable, onMove, onOpen }) {
  const move = editable
    ? h(
        'label',
        { class: 'kanban-card__move' },
        h('span', { class: 'sr-only' }, `Déplacer « ${task.name} » vers`),
        h(
          'select',
          {
            class: 'input',
            'aria-label': `Déplacer « ${task.name} » vers une autre colonne`,
            'data-role': 'move',
            onChange: (e) => onMove(task.id, e.target.value),
          },
          ...columns.map((c) => h('option', { value: c.code, selected: c.code === task.status }, c.label)),
        ),
      )
    : null;
  return h(
    'article',
    {
      class: 'kanban-card',
      'data-task-id': task.id,
      draggable: editable ? 'true' : null,
      onDragstart: editable
        ? (e) => {
            e.dataTransfer?.setData('text/plain', task.id);
            if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
          }
        : null,
    },
    h('h4', { class: 'kanban-card__title' }, h('button', { type: 'button', class: 'link-button', onClick: () => onOpen(task) }, task.name)),
    h(
      'p',
      { class: 'kanban-card__badges' },
      badge({ label: `Priorité : ${labelOf(PRIORITIES, task.priority)}`, tone: PRIORITY_TONE[task.priority] ?? 'neutral' }),
      ...(task.labels ?? []).map((l) => h('span', { class: 'kanban-card__label' }, l)),
    ),
    h(
      'dl',
      { class: 'kanban-card__facts' },
      h('dt', {}, 'Responsable'),
      h('dd', {}, assigneeName ?? '—'),
      h('dt', {}, 'Échéance'),
      h('dd', {}, dateFr(task.end), late ? h('strong', { class: 'late' }, ' (en retard)') : null),
    ),
    h(
      'label',
      { class: 'kanban-card__progress' },
      `Avancement : ${task.progress ?? 0} %`,
      h('progress', { max: 100, value: task.progress ?? 0 }, `${task.progress ?? 0} %`),
    ),
    move,
  );
}
