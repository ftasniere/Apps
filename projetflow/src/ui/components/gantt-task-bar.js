import { svg } from '../../core/svg.js';
import { toDay } from '../../modules/planning/calendar.js';

const dateFr = (iso) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '—';
const plural = (n, word) => `${n} ${word}${Math.abs(n) > 1 ? 's' : ''}`;

/** Description textuelle complète d'une ligne (étiquette ARIA et info-bulle). */
export function describeRow(row, calc, resourceName) {
  const { item, type } = row;
  const critical = calc?.critical ? ' Chemin critique.' : '';
  const float =
    calc && !calc.critical ? ` Marge totale : ${plural(calc.totalFloat, 'jour')} ouvré${Math.abs(calc.totalFloat) > 1 ? 's' : ''}.` : '';
  if (type === 'milestone')
    return `Jalon « ${item.name} » le ${dateFr(item.date)}.${item.ownerId ? ` Responsable : ${resourceName(item.ownerId)}.` : ''}${critical}${float}`;
  const who = item.assigneeId ? ` Responsable : ${resourceName(item.assigneeId)}.` : '';
  const label = type === 'phase' ? 'Phase' : 'Tâche';
  const dates = item.start ? ` du ${dateFr(item.start)} au ${dateFr(item.end)}` : ' sans dates';
  return `${label} « ${item.name} »${dates}${item.durationDays ? `, durée ${plural(item.durationDays, 'jour')} ouvré${item.durationDays > 1 ? 's' : ''}` : ''}, avancement ${item.progress ?? 0} %.${who}${critical}${float}`;
}

/**
 * Éléments SVG d'une ligne du Gantt : barre de tâche (avancement superposé), accolade de phase ou losange de jalon.
 * `handlers` : { select, beginDrag(mode, event), keydown(event) } ; `editable` ajoute la poignée de durée.
 */
export function createBar({ row, geometry, calc, label, editable, handlers, height }) {
  const { x1, x2, y } = geometry;
  const critical = Boolean(calc?.critical);
  const common = {
    class: `gantt-bar gantt-bar--${row.type}${critical ? ' gantt-bar--critical' : ''}`,
    tabindex: 0,
    role: 'button',
    'aria-roledescription': row.type === 'milestone' ? 'jalon' : row.type === 'phase' ? 'phase' : 'barre de tâche',
    'aria-label': label,
    'data-id': row.id,
    'data-critical': critical ? 'true' : 'false',
    onClick: () => handlers.select(row),
    onKeydown: (event) => handlers.keydown(row, event),
    onPointerenter: () => handlers.show(row, geometry, label),
    onPointerleave: () => handlers.hide(),
    onFocus: () => handlers.show(row, geometry, label),
    onBlur: () => handlers.hide(),
  };
  const top = y - height / 2;

  if (row.type === 'milestone') {
    const r = height * 0.38;
    return svg(
      'g',
      common,
      svg('title', {}, label),
      svg('polygon', { class: 'gantt-diamond', points: `${x1},${y - r} ${x1 + r},${y} ${x1},${y + r} ${x1 - r},${y}` }),
      editable
        ? svg('rect', {
            class: 'gantt-hit',
            x: x1 - r,
            y: y - r,
            width: r * 2,
            height: r * 2,
            fill: 'transparent',
            onPointerdown: (e) => handlers.beginDrag(row, 'move', e),
          })
        : null,
    );
  }
  const width = Math.max(4, x2 - x1);
  if (row.type === 'phase') {
    return svg(
      'g',
      common,
      svg('title', {}, label),
      svg('rect', { class: 'gantt-phase', x: x1, y: top + height * 0.3, width, height: height * 0.4, rx: 2 }),
      svg('polygon', { class: 'gantt-phase', points: `${x1},${y} ${x1 + 6},${y} ${x1},${y + height * 0.4}` }),
      svg('polygon', { class: 'gantt-phase', points: `${x1 + width},${y} ${x1 + width - 6},${y} ${x1 + width},${y + height * 0.4}` }),
    );
  }
  const progress = Math.max(0, Math.min(100, row.item.progress ?? 0));
  return svg(
    'g',
    common,
    svg('title', {}, label),
    svg('rect', {
      class: 'gantt-task',
      x: x1,
      y: top,
      width,
      height,
      rx: 3,
      'data-role': 'bar',
      onPointerdown: editable ? (e) => handlers.beginDrag(row, 'move', e) : null,
    }),
    svg('rect', { class: 'gantt-progress', x: x1, y: top, width: (width * progress) / 100, height, rx: 3, 'pointer-events': 'none' }),
    editable
      ? svg('rect', {
          class: 'gantt-handle',
          x: x1 + width - 5,
          y: top,
          width: 5,
          height,
          'data-role': 'handle',
          onPointerdown: (e) => handlers.beginDrag(row, 'resize', e),
        })
      : null,
    width > 70 ? svg('text', { class: 'gantt-bar__label', x: x1 + 6, y: y + 4, 'pointer-events': 'none' }, row.item.name) : null,
  );
}

export const dayOf = (iso) => toDay(iso);
