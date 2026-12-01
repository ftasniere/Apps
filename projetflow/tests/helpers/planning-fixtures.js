/** Données de test fictives pour le planning. Lundi 2026-03-02 = jour de référence. */
import { createCalendar, toDay, toIso } from '../../src/modules/planning/calendar.js';

export const P = 'prj_TEST';
export const D = toDay;
export const ISO = toIso;
export const cal = (holidays = []) => createCalendar({ holidays: holidays.map(toDay) });

/** Tâche de test : `T('a', 3, { dependencies: [{ taskId: 'b' }] })`. */
export function T(id, durationDays, extra = {}) {
  const { dependencies = [], ...rest } = extra;
  return {
    id,
    projectId: P,
    name: `Tâche ${id}`,
    kind: 'task',
    mode: 'auto',
    durationDays,
    status: 'todo',
    priority: 'medium',
    progress: 0,
    dependencies: dependencies.map((d) => ({ type: 'FS', lagDays: 0, ...d })),
    ...rest,
  };
}

/** Jalon de test (nœud de durée nulle). */
export function M(id, extra = {}) {
  const { dependencies = [], ...rest } = extra;
  return {
    id,
    projectId: P,
    name: `Jalon ${id}`,
    isMilestone: true,
    durationDays: 0,
    mode: 'auto',
    status: 'todo',
    dependencies: dependencies.map((d) => ({ type: 'FS', lagDays: 0, ...d })),
    ...rest,
  };
}
