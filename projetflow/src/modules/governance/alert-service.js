/** Alertes de gouvernance : calculées à la volée (rien n'est stocké hormis les acquittements partagés). Fonctions pures. */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { isAlerting } from './risk-matrix.js';
import { resolveThresholds } from '../settings/config.js';

const DAY = 86_400_000;
const daysBetween = (fromIso, toIso) =>
  Math.floor((Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) / DAY);
const INACTIVE_PROJECT = new Set(['closed', 'cancelled', 'archived']);
const SEVERITY_RANK = { critical: 0, warning: 1, info: 2 };

export const ALERT_TYPES = Object.freeze({
  'risk.critical': 'Risque critique',
  'risk.review': 'Revue de risque dépassée',
  'action.overdue': 'Action en retard',
  'action.dueSoon': 'Action à échéance proche',
  'decision.pending': 'Décision en attente',
  'decision.deferred': 'Décision reportée à examiner',
  'change.stalled': 'Demande de changement en attente',
  'project.budget': 'Dépassement budgétaire',
  'project.late': 'Projet en retard',
  'project.dueSoon': 'Échéance de projet proche',
  'project.progress': 'Avancement en retard sur le prévu',
  'tasks.late': 'Tâches en retard',
});

export function computeAlerts({ today, matrix, thresholds, projects = [], risks = [], decisions = [], changeRequests = [], tasks = [] }) {
  const limits = resolveThresholds(thresholds);
  const active = new Set(projects.filter((p) => !p.deletedAt && !INACTIVE_PROJECT.has(p.status)).map((p) => p.id));
  const out = [];
  const add = (type, severity, projectId, objectId, message, fingerprint, extra = {}) =>
    out.push({
      key: `${type}:${projectId}:${objectId}`,
      type,
      severity,
      projectId,
      objectId,
      message,
      fingerprint: String(fingerprint),
      ...extra,
    });
  const a = matrix.alerts;

  for (const r of risks) {
    if (r.deletedAt || !active.has(r.projectId) || r.status === 'closed') continue;
    if (r.kind !== 'opportunity' && isAlerting(matrix, r.criticality))
      add('risk.critical', 'critical', r.projectId, r.id, `Risque critique « ${r.title} » (criticité ${r.criticality}).`, r.criticality);
    if (r.reviewDate && r.reviewDate < today)
      add('risk.review', 'warning', r.projectId, r.id, `La revue du risque « ${r.title} » était prévue le ${r.reviewDate}.`, r.reviewDate);
    for (const act of r.actions ?? []) {
      if (act.status === 'done' || act.status === 'cancelled' || !act.dueDate) continue;
      const id = `${r.id}/${act.id}`;
      if (act.dueDate < today)
        add('action.overdue', 'warning', r.projectId, id, `Action « ${act.title} » en retard (échéance ${act.dueDate}).`, act.dueDate, {
          riskId: r.id,
        });
      else if (daysBetween(today, act.dueDate) <= a.actionDueSoonDays)
        add('action.dueSoon', 'info', r.projectId, id, `Action « ${act.title} » à échéance le ${act.dueDate}.`, act.dueDate, {
          riskId: r.id,
        });
    }
  }
  for (const d of decisions) {
    if (d.deletedAt || !active.has(d.projectId)) continue;
    if (d.status === 'pending' && d.createdAt && daysBetween(d.createdAt, today) > a.pendingDecisionDays)
      add(
        'decision.pending',
        'warning',
        d.projectId,
        d.id,
        `Décision « ${d.subject} » en attente depuis plus de ${a.pendingDecisionDays} jours.`,
        `v${d.version ?? 1}`,
      );
    if (d.status === 'deferred' && d.deferredUntil && d.deferredUntil < today)
      add(
        'decision.deferred',
        'warning',
        d.projectId,
        d.id,
        `Décision « ${d.subject} » reportée au ${d.deferredUntil} : à réexaminer.`,
        d.deferredUntil,
      );
  }
  for (const c of changeRequests) {
    if (c.deletedAt || !active.has(c.projectId) || !['submitted', 'evaluated'].includes(c.status)) continue;
    const since = c.statusChangedAt ?? c.requestedAt;
    if (since && daysBetween(since, today) > a.changeStalledDays)
      add(
        'change.stalled',
        'warning',
        c.projectId,
        c.id,
        `Demande « ${c.title} » sans traitement depuis plus de ${a.changeStalledDays} jours.`,
        c.status,
      );
  }
  for (const p of projects) {
    if (!active.has(p.id)) continue;
    const planned = p.budget?.planned?.amountMinor;
    const spent = p.budget?.spent?.amountMinor;
    if (Number.isInteger(planned) && Number.isInteger(spent) && planned > 0) {
      const percent = (spent / planned) * 100;
      if (spent * 100 > limits.budget.criticalPercent * planned)
        add(
          'project.budget',
          'critical',
          p.id,
          p.id,
          `Budget consommé : ${Math.round(percent)} % du prévu (seuil critique ${limits.budget.criticalPercent} %).`,
          `${limits.budget.criticalPercent}:${spent}`,
        );
      else if (spent * 100 >= limits.budget.warningPercent * planned)
        add(
          'project.budget',
          'warning',
          p.id,
          p.id,
          `Budget consommé : ${Math.round(percent)} % du prévu (seuil d’avertissement ${limits.budget.warningPercent} %).`,
          `${limits.budget.warningPercent}:${spent}`,
        );
    } else if (Number.isInteger(planned) && Number.isInteger(spent) && spent > planned)
      add('project.budget', 'critical', p.id, p.id, 'Budget consommé supérieur au budget prévu.', spent);
    if (p.plannedEnd && (p.progress ?? 0) < 100) {
      const overdue = daysBetween(p.plannedEnd, today);
      if (overdue > limits.schedule.lateDays)
        add('project.late', 'warning', p.id, p.id, `La fin prévue du projet (${p.plannedEnd}) est dépassée.`, p.plannedEnd);
      else if (overdue <= 0 && limits.schedule.warningDays > 0 && -overdue <= limits.schedule.warningDays)
        add('project.dueSoon', 'info', p.id, p.id, `Fin prévue du projet le ${p.plannedEnd}.`, p.plannedEnd);
    }
    if (p.plannedStart && p.plannedEnd && p.plannedEnd > p.plannedStart) {
      const total = daysBetween(p.plannedStart, p.plannedEnd);
      const elapsed = Math.min(total, Math.max(0, daysBetween(p.plannedStart, today)));
      const expected = Math.round((elapsed / total) * 100);
      if (expected - (p.progress ?? 0) >= limits.progress.gapPoints)
        add(
          'project.progress',
          'warning',
          p.id,
          p.id,
          `Avancement ${p.progress ?? 0} % pour ${expected} % attendus à ce jour.`,
          `${expected - (p.progress ?? 0)}`,
        );
    }
  }
  const lateByProject = new Map();
  for (const t of tasks) {
    if (t.deletedAt || !active.has(t.projectId) || !t.end || t.end >= today || (t.progress ?? 0) >= 100) continue;
    lateByProject.set(t.projectId, (lateByProject.get(t.projectId) ?? 0) + 1);
  }
  for (const [projectId, count] of lateByProject)
    add('tasks.late', 'warning', projectId, projectId, `${count} tâche(s) ou jalon(s) en retard.`, count, { count });

  return out.sort(
    (x, y) => SEVERITY_RANK[x.severity] - SEVERITY_RANK[y.severity] || x.type.localeCompare(y.type) || x.key.localeCompare(y.key),
  );
}

/** Une alerte est acquittée si un acquittement porte la même clé ET la même empreinte (sinon elle réapparaît). */
export function splitAcknowledged(alerts, acks = []) {
  const open = [];
  const acknowledged = [];
  for (const alert of alerts) {
    const ack = [...acks].reverse().find((k) => k.alertKey === alert.key && k.fingerprint === alert.fingerprint);
    if (ack) acknowledged.push({ ...alert, acknowledgement: ack });
    else open.push(alert);
  }
  return { open, acknowledged };
}

export const countOpen = (alerts, acks) => splitAcknowledged(alerts, acks).open.length;

export function validateAcknowledgement({ reason }) {
  return String(reason ?? '').trim() ? {} : { reason: 'Le motif de l’acquittement est obligatoire.' };
}

/**
 * Centre d'alertes : calcul à la volée sur les données visibles + acquittements partagés (decisions.json › alertAcks).
 * Acquitter exige un motif, le droit `alerts.acknowledge` et reste valable tant que l'empreinte de l'alerte ne change pas.
 */
export function createAlertService({ listProjects, readGovernance, ackRepo, settings, getThresholds, auth, audit, now = Date.now }) {
  const actorId = () => auth.state().user?.id ?? null;
  async function current() {
    const [projects, matrix, data, thresholds] = await Promise.all([listProjects(), settings.get(), readGovernance(), getThresholds?.()]);
    const visible = new Set(projects.map((p) => p.id));
    const keep = (items) => items.filter((i) => !i.deletedAt && visible.has(i.projectId));
    const alerts = computeAlerts({
      today: new Date(now()).toISOString().slice(0, 10),
      matrix,
      thresholds,
      projects,
      risks: keep(data.risks),
      decisions: keep(data.decisions),
      changeRequests: keep(data.changeRequests),
      tasks: keep(data.tasks),
    });
    return { alerts, acks: data.alertAcks.filter((a) => visible.has(a.projectId)) };
  }
  return {
    /** @returns {Promise<{ open: object[], acknowledged: object[] }>} les alertes acquittées restent consultables */
    async list() {
      const { alerts, acks } = await current();
      return splitAcknowledged(alerts, acks);
    },
    async count() {
      const { open } = await this.list();
      return { total: open.length, critical: open.filter((a) => a.severity === 'critical').length };
    },
    async acknowledge(key, { reason }) {
      const errors = validateAcknowledgement({ reason });
      const { alerts } = await current();
      const alert = alerts.find((a) => a.key === key);
      if (!alert) throw new AppError('E_NOT_FOUND', 'Cette alerte n’existe plus.');
      auth.assertCan('alerts.acknowledge');
      if (Object.keys(errors).length) throw new AppError('E_VALIDATION', errors.reason, { details: { errors } });
      const ack = {
        id: newId('ack', { now: now() }),
        alertKey: alert.key,
        fingerprint: alert.fingerprint,
        projectId: alert.projectId,
        by: actorId(),
        at: new Date(now()).toISOString(),
        reason: reason.trim(),
      };
      await ackRepo.transact((draft) => draft.alertAcks.push(ack), { permission: 'alerts.acknowledge' });
      await audit.record({
        action: 'alert.acknowledge',
        actorId: actorId(),
        objectType: 'alert',
        objectId: alert.key,
        projectId: alert.projectId,
        reason: ack.reason,
        newValue: { type: alert.type, fingerprint: alert.fingerprint },
      });
      return ack;
    },
  };
}
