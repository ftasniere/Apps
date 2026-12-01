import { h, uniqueId } from '../../core/dom.js';
import { svg } from '../../core/svg.js';
import { toDay, toIso } from '../../modules/planning/calendar.js';
import {
  HEADER_HEIGHT,
  LABEL_WIDTH,
  ROW_HEIGHT,
  SCALES,
  axisTicks,
  buildRows,
  timelineRange,
  visibleRows,
} from '../../modules/planning/gantt-model.js';
import { createBar, describeRow } from './gantt-task-bar.js';
import { dependencyLine, dependencyPath } from './gantt-dependency.js';

const BAR_HEIGHT = 18;
const OVERSCAN = 6;

/**
 * Diagramme de Gantt SVG, virtualisé : seules les lignes visibles (plus un tampon) sont dessinées, donc le coût
 * de rendu ne dépend pas du nombre de tâches. Accessible : chaque barre est focalisable, décrite par une étiquette ARIA
 * complète et pilotable au clavier (flèches ±1 jour ouvré, Maj+flèches = durée, Entrée valide, Échap annule).
 *
 * @param {{ data: { tasks: object[], milestones: object[], analysis: object, resources: object[] }, calendar: object,
 *   filters?: object, scale?: string, zoom?: number, editable?: boolean,
 *   onMove?: (id: string, change: { start?: string, date?: string }, row: object) => void,
 *   onResize?: (id: string, change: { end: string }) => void, onSelect?: (row: object) => void }} options
 */
export function createGanttChart({
  data,
  calendar,
  filters = {},
  scale = 'week',
  zoom = 1,
  editable = false,
  onMove = () => {},
  onResize = () => {},
  onSelect = () => {},
}) {
  const state = { data, filters, scale, zoom, editable };
  const tooltipId = uniqueId('gantt-tip');
  let rows = [];
  let range = { from: 0, to: 0 };
  let px = 1;
  let frame = null;
  let drag = null;
  let pending = null;

  const live = h('div', { class: 'sr-only', 'aria-live': 'polite', 'data-role': 'gantt-live' });
  const tooltip = h('div', { class: 'gantt__tooltip', role: 'tooltip', id: tooltipId, hidden: true });
  const labels = h('div', { class: 'gantt__labels', 'aria-hidden': 'true' });
  const header = svg('svg', { class: 'gantt__header', 'aria-hidden': 'true', height: HEADER_HEIGHT });
  const body = svg('svg', { class: 'gantt__body', role: 'group', 'aria-label': 'Barres du planning', 'aria-describedby': tooltipId });
  const defs = svg(
    'defs',
    {},
    svg(
      'marker',
      { id: 'gantt-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto' },
      svg('path', { d: 'M0,0 L8,4 L0,8 z', class: 'gantt-arrow' }),
    ),
  );
  const rowsBox = h('div', { class: 'gantt__rows' }, labels, body);
  const head = h('div', { class: 'gantt__head' }, h('div', { class: 'gantt__corner' }, 'Tâches et jalons'), header);
  const inner = h('div', { class: 'gantt__inner' }, head, rowsBox, tooltip);
  const root = h(
    'div',
    { class: 'gantt', role: 'region', 'aria-label': 'Diagramme de Gantt (utilisez Tab pour parcourir les barres)', tabindex: '0' },
    inner,
    live,
  );

  const resourceName = (id) => state.data.resources.find((r) => r.id === id)?.displayName ?? id;
  const analysisOf = (id) => state.data.analysis?.items?.[id];
  const xOf = (day) => (day - range.from) * px;
  const span = (row) => {
    const start = row.item.start ?? row.item.date;
    const end = row.item.end ?? row.item.date;
    return start && end ? { start: toDay(start), end: toDay(end) } : null;
  };
  const geometry = (row, index) => {
    const s = span(row);
    if (!s) return null;
    const isMilestone = row.type === 'milestone';
    return { x1: xOf(s.start), x2: isMilestone ? xOf(s.start) : xOf(s.end + 1), y: index * ROW_HEIGHT + ROW_HEIGHT / 2 };
  };

  function layout() {
    rows = buildRows({ tasks: state.data.tasks, milestones: state.data.milestones, filters: state.filters });
    range = timelineRange(rows, 7, toDay(state.data.today));
    px = SCALES[state.scale].px * state.zoom;
  }

  function render() {
    frame = null;
    const width = Math.max(1, (range.to - range.from + 1) * px);
    const height = Math.max(ROW_HEIGHT, rows.length * ROW_HEIGHT);
    const win = visibleRows({
      scrollTop: root.scrollTop,
      viewportHeight: root.clientHeight - HEADER_HEIGHT,
      count: rows.length,
      overscan: OVERSCAN,
    });
    const x0 = Math.max(0, root.scrollLeft - LABEL_WIDTH);
    const x1 = x0 + (root.clientWidth || 1200);

    inner.style.width = `${LABEL_WIDTH + width}px`;
    rowsBox.style.height = `${height}px`;
    header.setAttribute('width', width);
    body.setAttribute('width', width);
    body.setAttribute('height', height);
    labels.style.height = `${height}px`;

    // Axe
    const ticks = axisTicks({ from: range.from, to: range.to, scale: state.scale, px, x0, x1 });
    header.replaceChildren(
      ...ticks.top.map((t) =>
        svg(
          'g',
          {},
          svg('rect', { class: 'gantt-axis-top', x: t.x, y: 0, width: t.width, height: HEADER_HEIGHT / 2 }),
          svg('text', { class: 'gantt-axis-text', x: t.x + 6, y: 16 }, t.label),
        ),
      ),
      ...ticks.bottom.map((t) =>
        svg(
          'g',
          {},
          svg('rect', {
            class: `gantt-axis-bottom${t.weekend ? ' gantt-weekend' : ''}`,
            x: t.x,
            y: HEADER_HEIGHT / 2,
            width: t.width,
            height: HEADER_HEIGHT / 2,
          }),
          svg('text', { class: 'gantt-axis-text', x: t.x + 4, y: HEADER_HEIGHT - 8 }, t.label),
        ),
      ),
    );

    // Grille : bandes de lignes, séparations verticales, aujourd'hui
    const grid = [];
    for (let i = win.first; i <= win.last; i += 1)
      if (i % 2) grid.push(svg('rect', { class: 'gantt-band', x: 0, y: i * ROW_HEIGHT, width, height: ROW_HEIGHT }));
    for (const t of ticks.bottom)
      grid.push(svg('line', { class: 'gantt-gridline', x1: t.x, x2: t.x, y1: win.first * ROW_HEIGHT, y2: (win.last + 1) * ROW_HEIGHT }));
    const todayX = xOf(toDay(state.data.today));
    if (todayX >= 0 && todayX <= width) grid.push(svg('line', { class: 'gantt-today', x1: todayX, x2: todayX, y1: 0, y2: height }));

    // Lignes visibles : barres + libellés
    const bars = [];
    const labelEls = [];
    const index = new Map(rows.map((r, i) => [r.id, i]));
    for (let i = win.first; i <= win.last; i += 1) {
      const row = rows[i];
      const geo = geometry(row, i);
      const calc = analysisOf(row.id);
      const text = describeRow(row, calc, resourceName);
      labelEls.push(
        h(
          'div',
          { class: `gantt__label gantt__label--${row.type}`, style: `top:${i * ROW_HEIGHT}px;padding-left:${8 + row.depth * 16}px` },
          row.item.name,
          calc?.critical ? h('abbr', { class: 'gantt__cp', title: 'Chemin critique' }, ' CP') : null,
        ),
      );
      if (geo)
        bars.push(
          createBar({
            row,
            geometry: geo,
            calc,
            label: text,
            editable: state.editable && row.type !== 'phase',
            height: BAR_HEIGHT,
            handlers,
          }),
        );
    }

    // Dépendances : tracées si au moins une extrémité est visible
    const links = [];
    for (let i = win.first; i <= win.last; i += 1) {
      const row = rows[i];
      for (const dep of row.item.dependencies ?? []) {
        const j = index.get(dep.taskId);
        if (j === undefined) continue;
        const from = geometry(rows[j], j);
        const to = geometry(row, i);
        if (!from || !to) continue;
        const critical = Boolean(analysisOf(dep.taskId)?.critical && analysisOf(row.id)?.critical);
        links.push(
          dependencyLine({
            dep: { from: dep.taskId, to: row.id, type: dep.type },
            path: dependencyPath({ type: dep.type, from, to, rowHeight: ROW_HEIGHT }),
            critical,
          }),
        );
      }
    }

    body.replaceChildren(defs, ...grid, ...links, ...bars);
    labels.replaceChildren(...labelEls);
    if (pending) applyPreview(pending);
  }

  const schedule = () => {
    if (frame) return;
    frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(render) : setTimeout(render, 16);
  };

  // ---- Info-bulle ----------------------------------------------------------------------------------------------
  const handlers = {
    select: (row) => onSelect(row),
    show(row, geo, text) {
      tooltip.textContent = text;
      tooltip.style.left = `${LABEL_WIDTH + geo.x2 + 8}px`;
      tooltip.style.top = `${HEADER_HEIGHT + geo.y + 12}px`;
      tooltip.hidden = false;
    },
    hide() {
      tooltip.hidden = true;
    },
    beginDrag(row, mode, event) {
      if (!state.editable) return;
      event.stopPropagation?.();
      const s = span(row);
      if (!s) return;
      drag = { row, mode, startX: event.clientX ?? 0, start: s.start, end: s.end, delta: 0, el: event.target?.closest?.('g') };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp, { once: true });
    },
    keydown(row, event) {
      const arrows = { ArrowLeft: -1, ArrowRight: 1 };
      if (event.key in arrows && state.editable && row.type !== 'phase') {
        event.preventDefault();
        stepPreview(row, arrows[event.key], event.shiftKey ? 'resize' : 'move');
      } else if (event.key === 'Enter' && pending && pending.row.id === row.id) {
        event.preventDefault();
        commit(pending);
      } else if (event.key === 'Escape' && pending) {
        event.preventDefault();
        pending = null;
        live.textContent = 'Modification annulée.';
        render();
      } else if ((event.key === 'Enter' || event.key === ' ') && !pending) {
        event.preventDefault();
        onSelect(row);
      }
    },
  };

  // ---- Édition directe : glisser (pointeur) et clavier ---------------------------------------------------------
  const normalize = (day, direction) => (direction >= 0 ? calendar.nextWorking(day) : calendar.prevWorking(day));

  function compute(row, mode, startDay, endDay) {
    if (row.type === 'milestone') return { start: toIso(startDay) };
    return mode === 'resize'
      ? { end: toIso(endDay) }
      : { start: toIso(startDay), end: toIso(calendar.endFromStart(startDay, row.item.durationDays ?? 1)) };
  }

  function applyPreview(p) {
    const el = body.querySelector(`[data-id="${p.row.id}"]`);
    if (!el) return;
    const s = span(p.row);
    if (p.mode === 'move') el.setAttribute('transform', `translate(${(toDay(p.preview.start) - s.start) * px},0)`);
    else {
      const bar = el.querySelector('[data-role="bar"]');
      bar?.setAttribute('width', Math.max(4, (toDay(p.preview.end) + 1 - s.start) * px));
    }
  }

  function stepPreview(row, direction, mode) {
    const s = span(row);
    const base = pending?.row.id === row.id ? pending : { row, mode, preview: { start: toIso(s.start), end: toIso(s.end) } };
    base.mode = row.type === 'milestone' ? 'move' : mode;
    if (base.mode === 'move') {
      const nextStart = calendar.shift(toDay(base.preview.start), direction);
      base.preview = compute(row, 'move', nextStart, 0);
      live.textContent = `Début le ${base.preview.start}. Entrée pour valider, Échap pour annuler.`;
    } else {
      const nextEnd = calendar.shift(toDay(base.preview.end ?? toIso(s.end)), direction);
      if (nextEnd < s.start) return;
      base.preview = { ...base.preview, end: toIso(nextEnd) };
      live.textContent = `Fin le ${base.preview.end}. Entrée pour valider, Échap pour annuler.`;
    }
    pending = base;
    applyPreview(pending);
  }

  function commit(p) {
    pending = null;
    if (p.mode === 'resize') onResize(p.row.id, { end: p.preview.end });
    else if (p.row.type === 'milestone') onMove(p.row.id, { date: p.preview.start }, p.row);
    else onMove(p.row.id, { start: p.preview.start }, p.row);
    live.textContent = 'Modification enregistrée.';
  }

  function onPointerMove(event) {
    if (!drag) return;
    drag.delta = Math.round(((event.clientX ?? 0) - drag.startX) / px);
    if (drag.mode === 'move') drag.el?.setAttribute('transform', `translate(${drag.delta * px},0)`);
    else drag.el?.querySelector('[data-role="bar"]')?.setAttribute('width', Math.max(4, (drag.end + drag.delta + 1 - drag.start) * px));
  }

  function onPointerUp() {
    window.removeEventListener('pointermove', onPointerMove);
    const d = drag;
    drag = null;
    if (!d || d.delta === 0) return render();
    if (d.mode === 'move') {
      const startDay = normalize(d.start + d.delta, d.delta);
      const change = compute(d.row, 'move', startDay, 0);
      if (d.row.type === 'milestone') onMove(d.row.id, { date: change.start }, d.row);
      else onMove(d.row.id, { start: change.start }, d.row);
    } else {
      const endDay = calendar.prevWorking(d.end + d.delta);
      if (endDay < d.start) return render();
      onResize(d.row.id, { end: toIso(endDay) });
    }
  }

  root.addEventListener('scroll', schedule, { passive: true });
  layout();
  render();

  return Object.assign(root, {
    /** Met à jour les paramètres d'affichage et/ou les données, puis redessine. */
    update(patch = {}) {
      Object.assign(state, patch);
      pending = null;
      layout();
      render();
    },
    /** Lignes affichées (utile aux tests et aux filtres). */
    rows: () => rows,
    drawnRowCount: () => body.querySelectorAll('.gantt-bar').length,
  });
}
