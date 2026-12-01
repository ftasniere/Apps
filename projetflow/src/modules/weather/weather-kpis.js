/**
 * Indicateurs de la météo, calculés à partir des DONNÉES RÉELLES du projet (avancement, budget, retards, risques, décisions,
 * actions, communication, parties prenantes, charge). Fonction PURE : les données lues sont fournies par le service.
 * Les montants sont des centimes entiers ; les pourcentages sont arrondis à l'entier.
 */
import { DEFAULT_THRESHOLDS } from './weather-rules.js';

const DAY = 86_400_000;
const day = (iso) => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
const daysBetween = (from, to) => Math.round((day(to) - day(from)) / DAY);
const percent = (part, whole) => (Number.isFinite(part) && Number.isFinite(whole) && whole > 0 ? Math.round((part / whole) * 100) : null);
const live = (items) => (items ?? []).filter((i) => !i.deletedAt);

/**
 * @param {object} data { project, tasks, milestones, risks, decisions, meetingActions, communication, stakeholders }
 * @param {{ today: string, thresholds?: object }} options
 */
export function computeIndicators(data, { today, thresholds = DEFAULT_THRESHOLDS }) {
  const p = data.project ?? {};
  const progressValue = Number.isFinite(p.progress) ? p.progress : 0;
  let expected = 0;
  if (p.plannedStart && p.plannedEnd && p.plannedEnd > p.plannedStart) {
    const total = daysBetween(p.plannedStart, p.plannedEnd);
    expected = Math.round((Math.min(total, Math.max(0, daysBetween(p.plannedStart, today))) / total) * 100);
  }
  const tasks = live(data.tasks).filter((t) => t.kind !== 'phase');
  const lateTasks = tasks.filter((t) => t.end && t.end < today && (t.progress ?? 0) < 100);
  const milestones = live(data.milestones);
  const achieved = (m) => ['done', 'achieved', 'reached'].includes(m.status);
  const lateMilestones = milestones.filter((m) => m.date && m.date < today && !achieved(m));
  const upcoming = milestones
    .filter((m) => m.date && m.date >= today && !achieved(m))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5)
    .map((m) => ({ id: m.id, name: m.name, date: m.date }));

  const planned = p.budget?.planned?.amountMinor;
  const committed = p.budget?.committed?.amountMinor;
  const spent = p.budget?.spent?.amountMinor;

  const openRisks = live(data.risks).filter((r) => r.kind !== 'opportunity' && r.status !== 'closed');
  const t = thresholds.risks;
  const critical = openRisks.filter((r) => r.criticality >= t.criticalCriticality);
  const high = openRisks.filter((r) => r.criticality >= t.highCriticality && r.criticality < t.criticalCriticality);
  const riskActions = openRisks.flatMap((r) =>
    (r.actions ?? []).filter((a) => !['done', 'cancelled'].includes(a.status) && a.dueDate && a.dueDate < today),
  );
  const meetingActions = (data.meetingActions ?? []).filter((a) => a.status !== 'done' && a.dueDate && a.dueDate < today);

  const pending = live(data.decisions).filter((d) => d.status === 'pending');
  const ages = pending.map((d) => (d.createdAt ? Math.max(0, daysBetween(d.createdAt, today)) : 0));

  const keyPeople = live(data.stakeholders).filter((s) => s.influence >= 3 && s.interest >= 3);
  const atRisk = keyPeople.filter((s) => ['opponent', 'reluctant'].includes(s.supportLevel));

  const load = new Map();
  for (const task of tasks) {
    if (!task.assigneeId || (task.progress ?? 0) >= 100) continue;
    load.set(task.assigneeId, (load.get(task.assigneeId) ?? 0) + (task.durationDays ?? 0) * (1 - (task.progress ?? 0) / 100));
  }
  const capacity = thresholds.resources.capacityDays;
  const overloaded = [...load.values()].filter((days) => days > capacity);

  return {
    progress: { value: progressValue, expected, gap: Math.max(0, expected - progressValue) },
    budget: {
      planned: Number.isInteger(planned) ? planned : null,
      committed: Number.isInteger(committed) ? committed : null,
      spent: Number.isInteger(spent) ? spent : null,
      spentPercent: percent(spent, planned),
      committedPercent: percent(committed, planned),
    },
    schedule: {
      plannedEnd: p.plannedEnd ?? null,
      daysToEnd: p.plannedEnd ? daysBetween(today, p.plannedEnd) : null,
      daysOverdue: p.plannedEnd && progressValue < 100 && p.plannedEnd < today ? daysBetween(p.plannedEnd, today) : 0,
      lateTasks: lateTasks.length,
      lateMilestones: lateMilestones.length,
      upcomingMilestones: upcoming,
    },
    risks: {
      open: openRisks.length,
      critical: critical.length,
      high: high.length,
      overdueActions: riskActions.length,
      top: [...openRisks]
        .sort((a, b) => b.criticality - a.criticality)
        .slice(0, 5)
        .map((r) => ({ id: r.id, title: r.title, criticality: r.criticality })),
    },
    decisions: { pending: pending.length, oldestDays: ages.length ? Math.max(...ages) : 0 },
    actions: {
      overdue: riskActions.length + meetingActions.length,
      overdueRiskActions: riskActions.length,
      overdueMeetingActions: meetingActions.length,
    },
    communication: {
      late: data.communication?.late ?? 0,
      awaitingValidation: data.communication?.awaitingValidation ?? 0,
      coverage: data.communication?.coverage ?? null,
    },
    stakeholders: { total: keyPeople.length, atRisk: atRisk.length },
    resources: {
      overloaded: overloaded.length,
      maxLoadDays: load.size ? Math.round(Math.max(...load.values())) : 0,
      capacityDays: capacity,
    },
  };
}

/** Points d'attention : écarts et risques mis en évidence, classés par gravité (rouge avant orange). */
export function attentionPoints(dimensions) {
  return dimensions
    .filter((d) => d.status !== 'green')
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'red' ? -1 : 1))
    .map((d) => ({ code: d.code, status: d.status, text: d.justification || (d.reasons ?? []).join(' ') }));
}
