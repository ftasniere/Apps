/** Modèle d'affichage du Gantt : lignes, période, graduations, fenêtre visible (fonctions pures). */
import { toDay } from './calendar.js';

export const ROW_HEIGHT = 30;
export const HEADER_HEIGHT = 48;
export const LABEL_WIDTH = 240;
/** `px` : largeur d'un jour calendaire à l'échelle 1. */
export const SCALES = Object.freeze({
  day: Object.freeze({ label: 'Jour', px: 28 }),
  week: Object.freeze({ label: 'Semaine', px: 9 }),
  month: Object.freeze({ label: 'Mois', px: 3 }),
  quarter: Object.freeze({ label: 'Trimestre', px: 1 }),
});

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
const matchesTask = (t, f) =>
  (!f.assigneeId || t.assigneeId === f.assigneeId) && (!f.status || t.status === f.status) && (!f.priority || t.priority === f.priority);
const matchesMilestone = (m, f) => (!f.assigneeId || m.ownerId === f.assigneeId) && (!f.status || m.status === f.status) && !f.priority;

/** @returns {{ id: string, type: 'phase'|'task'|'milestone', depth: number, item: object }[]} */
export function buildRows({ tasks, milestones, filters = {} }) {
  const live = tasks.filter((t) => !t.deletedAt);
  const phases = live.filter((t) => t.kind === 'phase').sort(byOrder);
  const work = live.filter((t) => t.kind !== 'phase');
  const ms = milestones.filter((m) => !m.deletedAt);
  const filtered = Boolean(filters.assigneeId || filters.status || filters.priority || filters.phaseId);
  const row = (type, item, depth) => ({ id: item.id, type, depth, item });
  const rows = [];

  for (const phase of phases) {
    if (filters.phaseId && filters.phaseId !== phase.id) continue;
    const kids = work.filter((t) => t.parentId === phase.id && matchesTask(t, filters)).sort(byOrder);
    const phaseMs = ms.filter((m) => m.phaseId === phase.id && matchesMilestone(m, filters));
    if (filtered && !kids.length && !phaseMs.length) continue;
    rows.push(row('phase', phase, 0), ...kids.map((t) => row('task', t, 1)), ...phaseMs.map((m) => row('milestone', m, 1)));
  }
  if (!filters.phaseId) {
    const phaseIds = new Set(phases.map((p) => p.id));
    rows.push(
      ...work
        .filter((t) => !phaseIds.has(t.parentId) && matchesTask(t, filters))
        .sort(byOrder)
        .map((t) => row('task', t, 0)),
    );
    rows.push(...ms.filter((m) => !phaseIds.has(m.phaseId) && matchesMilestone(m, filters)).map((m) => row('milestone', m, 0)));
  }
  return rows;
}

const startOf = (r) => r.item.start ?? r.item.date;
const endOf = (r) => r.item.end ?? r.item.date;

/** Période affichée (jours d'époque) : dates extrêmes + marge ; 60 jours à partir d'aujourd'hui s'il n'y a rien. */
export function timelineRange(rows, pad = 7, fallbackDay = toDay(new Date().toISOString().slice(0, 10))) {
  let from = Infinity;
  let to = -Infinity;
  for (const r of rows) {
    const s = startOf(r);
    const e = endOf(r);
    if (s) from = Math.min(from, toDay(s));
    if (e) to = Math.max(to, toDay(e));
  }
  return Number.isFinite(from) && Number.isFinite(to)
    ? { from: from - pad, to: to + pad }
    : { from: fallbackDay - pad, to: fallbackDay + 60 };
}

/** Lignes à dessiner pour le défilement courant (avec tampon). */
export function visibleRows({ scrollTop, viewportHeight, count, overscan = 6 }) {
  const height = viewportHeight > 0 ? viewportHeight : ROW_HEIGHT * 20;
  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - overscan);
  const last = Math.min(count - 1, Math.ceil((scrollTop + height) / ROW_HEIGHT) + overscan - 1);
  return { first, last };
}

const fmt = (options) => new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' });
const monthLabel = fmt({ month: 'long', year: 'numeric' });
const monthShort = fmt({ month: 'short' });
const asDate = (day) => new Date(day * 86_400_000);

function isoWeek(day) {
  const d = asDate(day);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 86_400_000);
  const first = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((thursday - first) / 86_400_000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
}

/** Graduations de l'axe, limitées à la fenêtre horizontale [x0, x1] (en pixels). */
export function axisTicks({ from, to, scale, px, x0, x1 }) {
  const firstDay = Math.max(from, from + Math.floor(x0 / px) - 1);
  const lastDay = Math.min(to, from + Math.ceil(x1 / px) + 1);
  const x = (day) => (day - from) * px;
  const top = [];
  const bottom = [];
  const pushGroup = (list, key, label, day, nextDay) => {
    const last = list.at(-1);
    if (last?.key === key) last.width = x(Math.min(nextDay, to + 1)) - last.x;
    else list.push({ key, label, x: x(day), width: x(Math.min(nextDay, to + 1)) - x(day) });
  };

  for (let day = firstDay; day <= lastDay; day += 1) {
    const d = asDate(day);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    if (scale === 'day' || scale === 'week') {
      pushGroup(top, `${y}-${m}`, monthLabel.format(d), day, day + 1);
      if (scale === 'day')
        bottom.push({ key: day, label: String(d.getUTCDate()), x: x(day), width: px, weekend: [0, 6].includes(d.getUTCDay()) });
      else if (d.getUTCDay() === 1 || day === firstDay) {
        if (d.getUTCDay() === 1) bottom.push({ key: day, label: `S${isoWeek(day)}`, x: x(day), width: px * 7 });
      }
    } else if (scale === 'month') {
      pushGroup(top, String(y), String(y), day, day + 1);
      if (d.getUTCDate() === 1 || day === firstDay) {
        const key = `${y}-${m}`;
        if (!bottom.some((t) => t.key === key))
          bottom.push({ key, label: monthShort.format(d), x: x(Math.max(from, day - d.getUTCDate() + 1)), width: 30 * px });
      }
    } else {
      pushGroup(top, String(y), String(y), day, day + 1);
      const q = Math.floor(m / 3) + 1;
      const key = `${y}-T${q}`;
      if (!bottom.some((t) => t.key === key)) bottom.push({ key, label: `T${q}`, x: x(day), width: 91 * px });
    }
  }
  return { top, bottom };
}
