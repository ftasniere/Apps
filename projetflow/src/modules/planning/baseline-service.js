/** Baseline de planning : instantané des dates et comparaison prévu / réalisé / restant (fonctions pures). */
import { toDay } from './calendar.js';

export const MAX_BASELINES = 3;
const live = (list) => list.filter((e) => !e.deletedAt);

export function createBaselineSnapshot({ name, tasks, milestones, now, actorId }) {
  return {
    name,
    createdAt: new Date(now).toISOString(),
    createdBy: actorId ?? null,
    tasks: live(tasks)
      .filter((t) => t.kind !== 'phase' && t.start && t.end)
      .map((t) => ({ taskId: t.id, start: t.start, end: t.end, durationDays: t.durationDays })),
    milestones: live(milestones)
      .filter((m) => m.date)
      .map((m) => ({ milestoneId: m.id, date: m.date })),
  };
}

/** Conserve les `MAX_BASELINES` plus récentes. */
export const trimBaselines = (baselines) => [...baselines].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)).slice(-MAX_BASELINES);

const stateOf = (variance) => (variance > 0 ? 'late' : variance < 0 ? 'early' : 'on-track');

/**
 * Écarts en jours ouvrés (positif = en retard) entre la baseline et le planning courant.
 * « Réalisé » = durée × avancement ; « restant » = durée − réalisé.
 */
export function compareToBaseline({ baseline, tasks, milestones, calendar }) {
  const gap = (from, to) => calendar.diff(calendar.nextWorking(toDay(from)), calendar.nextWorking(toDay(to)));
  const rows = [];
  const seen = new Set();

  for (const t of live(tasks).filter((x) => x.kind !== 'phase')) {
    const b = baseline.tasks.find((x) => x.taskId === t.id);
    seen.add(t.id);
    const durationDays = t.durationDays ?? 0;
    const doneDays = Math.round((durationDays * (t.progress ?? 0)) / 100);
    const row = {
      id: t.id,
      kind: 'task',
      name: t.name,
      progress: t.progress ?? 0,
      currentStart: t.start,
      currentEnd: t.end,
      plannedDays: b?.durationDays ?? null,
      doneDays,
      remainingDays: durationDays - doneDays,
    };
    if (!b) rows.push({ ...row, state: 'added' });
    else if (!t.start || !t.end)
      rows.push({
        ...row,
        baselineStart: b.start,
        baselineEnd: b.end,
        state: 'on-track',
        startVariance: 0,
        endVariance: 0,
        durationVariance: 0,
      });
    else {
      const endVariance = gap(b.end, t.end);
      rows.push({
        ...row,
        baselineStart: b.start,
        baselineEnd: b.end,
        startVariance: gap(b.start, t.start),
        endVariance,
        durationVariance: durationDays - b.durationDays,
        state: stateOf(endVariance),
      });
    }
  }
  for (const b of baseline.tasks.filter((x) => !seen.has(x.taskId)))
    rows.push({
      id: b.taskId,
      kind: 'task',
      name: b.taskId,
      baselineStart: b.start,
      baselineEnd: b.end,
      plannedDays: b.durationDays,
      state: 'removed',
    });

  for (const m of live(milestones)) {
    const b = baseline.milestones.find((x) => x.milestoneId === m.id);
    seen.add(m.id);
    if (!b) rows.push({ id: m.id, kind: 'milestone', name: m.name, currentEnd: m.date, state: 'added' });
    else {
      const variance = m.date ? gap(b.date, m.date) : 0;
      rows.push({
        id: m.id,
        kind: 'milestone',
        name: m.name,
        baselineEnd: b.date,
        currentEnd: m.date,
        startVariance: variance,
        endVariance: variance,
        state: stateOf(variance),
      });
    }
  }
  for (const b of baseline.milestones.filter((x) => !seen.has(x.milestoneId)))
    rows.push({ id: b.milestoneId, kind: 'milestone', name: b.milestoneId, baselineEnd: b.date, state: 'removed' });

  const latest = (dates) => dates.filter(Boolean).reduce((max, d) => (d > max ? d : max), '');
  const baselineFinish = latest([...baseline.tasks.map((t) => t.end), ...baseline.milestones.map((m) => m.date)]);
  const currentFinish = latest(rows.filter((r) => r.state !== 'removed').map((r) => r.currentEnd));
  return {
    rows,
    summary: {
      baselineFinish: baselineFinish || null,
      currentFinish: currentFinish || null,
      finishVariance: baselineFinish && currentFinish ? gap(baselineFinish, currentFinish) : 0,
      lateCount: rows.filter((r) => r.state === 'late').length,
      addedCount: rows.filter((r) => r.state === 'added').length,
      removedCount: rows.filter((r) => r.state === 'removed').length,
    },
  };
}
