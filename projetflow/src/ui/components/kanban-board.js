import { h } from '../../core/dom.js';
import { kanbanCard } from './kanban-card.js';

/**
 * Tableau Kanban : une colonne par statut du workflow (compteur, limite WIP), cartes déplaçables.
 * @param {{ board: { columns: object[], unknown: object[] }, resources: object[], editable: boolean, today: string,
 *   onMove: (taskId: string, status: string) => void, onOpen: (task: object) => void }} options
 */
export function createKanbanBoard({ board, resources, editable, today, onMove, onOpen }) {
  const names = new Map(resources.map((r) => [r.id, r.displayName]));
  const columns = board.columns;
  const done = new Set(columns.filter((c) => c.category === 'done').map((c) => c.code));
  const isLate = (t) => Boolean(t.end) && t.end < today && !done.has(t.status) && (t.progress ?? 0) < 100;
  const card = (t) => kanbanCard({ task: t, assigneeName: names.get(t.assigneeId), columns, late: isLate(t), editable, onMove, onOpen });

  const column = (c) => {
    const list = h(
      'div',
      { class: 'kanban-column__cards' },
      ...(c.tasks.length ? c.tasks.map(card) : [h('p', { class: 'empty' }, 'Aucune tâche.')]),
    );
    const section = h(
      'section',
      {
        class: `kanban-column${c.overLimit ? ' kanban-column--over' : ''}`,
        'data-status': c.code,
        'aria-labelledby': `kanban-h-${c.code}`,
      },
      h(
        'h3',
        { id: `kanban-h-${c.code}`, class: 'kanban-column__title' },
        c.label,
        ' ',
        h('span', { class: 'kanban-column__count', 'data-role': 'count', 'aria-label': `${c.count} tâche(s)` }, String(c.count)),
        c.wipLimit
          ? h('span', { class: 'kanban-column__wip' }, c.overLimit ? ` — limite de ${c.wipLimit} dépassée` : ` / ${c.wipLimit}`)
          : null,
      ),
      list,
    );
    if (editable) {
      section.addEventListener('dragover', (e) => {
        e.preventDefault();
        section.classList.add('kanban-column--target');
      });
      section.addEventListener('dragleave', () => section.classList.remove('kanban-column--target'));
      section.addEventListener('drop', (e) => {
        e.preventDefault();
        section.classList.remove('kanban-column--target');
        const id = e.dataTransfer?.getData('text/plain');
        if (id) onMove(id, c.code);
      });
    }
    return section;
  };

  return h(
    'div',
    { class: 'kanban', role: 'region', 'aria-label': 'Tableau Kanban' },
    board.unknown.length
      ? h(
          'section',
          { class: 'kanban-column kanban-column--unknown', 'data-status': '__unknown' },
          h(
            'h3',
            { class: 'kanban-column__title' },
            'Statut inconnu ',
            h('span', { class: 'kanban-column__count' }, String(board.unknown.length)),
          ),
          h('div', { class: 'kanban-column__cards' }, ...board.unknown.map(card)),
        )
      : null,
    ...columns.map(column),
  );
}
