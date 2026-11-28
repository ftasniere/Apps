import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAlerts, splitAcknowledged, validateAcknowledgement, countOpen } from '../../../src/modules/governance/alert-service.js';
import { DEFAULT_GOVERNANCE } from '../../../src/modules/governance/risk-matrix.js';
import { TODAY, PRJ, risk, action, decision, change } from '../../helpers/governance-fixtures.js';

const base = {
  today: TODAY,
  matrix: DEFAULT_GOVERNANCE,
  projects: [{ id: PRJ, status: 'in_progress', plannedEnd: '2026-12-31' }],
  risks: [],
  decisions: [],
  changeRequests: [],
  tasks: [],
  acks: [],
};
const run = (patch) => computeAlerts({ ...base, ...patch });
const types = (alerts) => alerts.map((a) => a.type).sort();

test('rien à signaler : aucune alerte', () => {
  assert.deepEqual(run({ risks: [risk('r1')] }), []);
});

test('risque critique ouvert → alerte critique ; sous le seuil, clos ou opportunité → aucune', () => {
  const a = run({ risks: [risk('r1', { criticality: 20, probability: 4, impact: 5 })] });
  assert.deepEqual([a[0].type, a[0].severity, a[0].projectId, a[0].objectId], ['risk.critical', 'critical', PRJ, 'r1']);
  assert.deepEqual(run({ risks: [risk('r1', { criticality: 14 })] }), []);
  assert.deepEqual(run({ risks: [risk('r1', { criticality: 25, status: 'closed' })] }), []);
  assert.deepEqual(run({ risks: [risk('r1', { criticality: 25, kind: 'opportunity' })] }), []);
});

test('le seuil d’alerte suit la configuration', () => {
  const matrix = { ...DEFAULT_GOVERNANCE, alertLevel: 'high' };
  assert.equal(run({ matrix, risks: [risk('r1', { criticality: 10 })] }).length, 1);
});

test('revue de risque dépassée', () => {
  assert.deepEqual(types(run({ risks: [risk('r1', { reviewDate: '2026-03-01' })] })), ['risk.review']);
  assert.deepEqual(run({ risks: [risk('r1', { reviewDate: TODAY })] }), []);
});

test('actions : en retard, ou à échéance proche ; terminées/annulées ignorées', () => {
  const r = (acts) => run({ risks: [risk('r1', { actions: acts })] });
  assert.deepEqual(types(r([action('a1', { dueDate: '2026-03-08' })])), ['action.overdue']);
  assert.deepEqual(types(r([action('a1', { dueDate: '2026-03-12' })])), ['action.dueSoon']);
  assert.deepEqual(r([action('a1', { dueDate: '2026-03-13' })]), []);
  assert.deepEqual(
    r([action('a1', { dueDate: '2026-03-01', status: 'done' }), action('a2', { dueDate: '2026-03-01', status: 'cancelled' })]),
    [],
  );
});

test('décisions en attente depuis plus de N jours ; reportées dont la date est passée', () => {
  assert.deepEqual(types(run({ decisions: [decision('d1', { createdAt: '2026-02-20T00:00:00.000Z' })] })), ['decision.pending']);
  assert.deepEqual(run({ decisions: [decision('d1', { createdAt: '2026-03-05T00:00:00.000Z' })] }), []);
  assert.deepEqual(types(run({ decisions: [decision('d1', { status: 'deferred', deferredUntil: '2026-03-01' })] })), ['decision.deferred']);
  assert.deepEqual(run({ decisions: [decision('d1', { status: 'approved', createdAt: '2026-01-01T00:00:00.000Z' })] }), []);
});

test('demande de changement en attente de traitement depuis trop longtemps', () => {
  assert.deepEqual(types(run({ changeRequests: [change('c1', { requestedAt: '2026-02-20T00:00:00.000Z' })] })), ['change.stalled']);
  assert.deepEqual(run({ changeRequests: [change('c1', { status: 'approved', requestedAt: '2026-01-01T00:00:00.000Z' })] }), []);
});

test('dépassement budgétaire, projet en retard, tâches en retard', () => {
  const project = (extra) => [{ id: PRJ, status: 'in_progress', plannedEnd: '2026-12-31', ...extra }];
  const money = (n) => ({ amountMinor: n, currency: 'EUR' });
  assert.deepEqual(types(run({ projects: project({ budget: { planned: money(100), spent: money(150) } }) })), ['project.budget']);
  assert.deepEqual(types(run({ projects: project({ plannedEnd: '2026-03-01', progress: 80 }) })), ['project.late']);
  assert.deepEqual(run({ projects: project({ plannedEnd: '2026-03-01', status: 'closed' }) }), []);
  const tasks = [
    { id: 't1', projectId: PRJ, end: '2026-03-02', progress: 50 },
    { id: 't2', projectId: PRJ, end: '2026-03-02', progress: 100 },
    { id: 't3', projectId: PRJ, end: '2026-03-02', progress: 0, deletedAt: 'x' },
  ];
  const late = run({ tasks });
  assert.deepEqual([late[0].type, late[0].count], ['tasks.late', 1]);
});

test('projets supprimés ou clos : leurs éléments ne génèrent pas d’alerte', () => {
  assert.deepEqual(run({ projects: [{ id: PRJ, deletedAt: 'x' }], risks: [risk('r1', { criticality: 25 })] }), []);
  assert.deepEqual(run({ projects: [{ id: PRJ, status: 'archived' }], risks: [risk('r1', { criticality: 25 })] }), []);
});

test('tri : critiques d’abord, puis par type et identifiant (stable)', () => {
  const a = run({ risks: [risk('r2', { reviewDate: '2026-03-01' }), risk('r1', { criticality: 25 })] });
  assert.deepEqual(
    a.map((x) => x.type),
    ['risk.critical', 'risk.review'],
  );
});

test('acquittement partagé : masque l’alerte tant que son empreinte est inchangée', () => {
  const alerts = run({ risks: [risk('r1', { criticality: 20 })] });
  const ack = {
    alertKey: alerts[0].key,
    fingerprint: alerts[0].fingerprint,
    by: 'usr_1',
    at: '2026-03-09T08:00:00.000Z',
    reason: 'Pris en charge',
  };
  const { open, acknowledged } = splitAcknowledged(alerts, [ack]);
  assert.deepEqual([open.length, acknowledged.length], [0, 1]);
  assert.equal(acknowledged[0].acknowledgement.by, 'usr_1', 'les alertes acquittées restent consultables');
  assert.equal(countOpen(alerts, [ack]), 0);
});

test('l’alerte réapparaît si la situation change (criticité qui augmente)', () => {
  const before = run({ risks: [risk('r1', { criticality: 15 })] })[0];
  const ack = { alertKey: before.key, fingerprint: before.fingerprint, by: 'usr_1', at: '2026-03-09T08:00:00.000Z', reason: 'ok' };
  const worse = run({ risks: [risk('r1', { criticality: 25 })] });
  assert.equal(splitAcknowledged(worse, [ack]).open.length, 1);
});

test('acquittement : motif obligatoire', () => {
  assert.ok(validateAcknowledgement({ reason: '  ' }).reason);
  assert.deepEqual(validateAcknowledgement({ reason: 'Suivi en comité' }), {});
});

test('seuils paramétrables : budget (avertissement puis critique)', () => {
  const money = (n) => ({ amountMinor: n, currency: 'EUR' });
  const project = (spent) => [
    { id: PRJ, status: 'in_progress', plannedEnd: '2026-12-31', budget: { planned: money(1000), spent: money(spent) } },
  ];
  const thresholds = {
    budget: { warningPercent: 80, criticalPercent: 110 },
    schedule: { lateDays: 0, warningDays: 7 },
    progress: { gapPoints: 15 },
  };
  const sev = (spent) => run({ thresholds, projects: project(spent) }).map((a) => [a.type, a.severity]);
  assert.deepEqual(sev(700), []);
  assert.deepEqual(sev(850), [['project.budget', 'warning']]);
  assert.deepEqual(sev(1100), [['project.budget', 'warning']], 'jusqu’au seuil critique inclus');
  assert.deepEqual(sev(1200), [['project.budget', 'critical']]);
});

test('seuils paramétrables : retard tolérée en jours, échéance proche', () => {
  const thresholds = (lateDays, warningDays = 7) => ({
    budget: { warningPercent: 90, criticalPercent: 100 },
    schedule: { lateDays, warningDays },
    progress: { gapPoints: 15 },
  });
  const projects = (plannedEnd) => [{ id: PRJ, status: 'in_progress', plannedEnd, progress: 50 }];
  assert.deepEqual(types(run({ thresholds: thresholds(0), projects: projects('2026-03-08') })), ['project.late']);
  assert.deepEqual(types(run({ thresholds: thresholds(3), projects: projects('2026-03-08') })), [], 'tolérance de 3 jours');
  assert.deepEqual(types(run({ thresholds: thresholds(3), projects: projects('2026-03-05') })), ['project.late']);
  assert.deepEqual(types(run({ thresholds: thresholds(0, 7), projects: projects('2026-03-14') })), ['project.dueSoon']);
  assert.deepEqual(types(run({ thresholds: thresholds(0, 2), projects: projects('2026-03-14') })), []);
});

test('seuils paramétrables : écart entre avancement réel et avancement attendu', () => {
  const thresholds = {
    budget: { warningPercent: 90, criticalPercent: 100 },
    schedule: { lateDays: 0, warningDays: 0 },
    progress: { gapPoints: 20 },
  };
  const at = (progress) => [{ id: PRJ, status: 'in_progress', plannedStart: '2026-03-02', plannedEnd: '2026-03-20', progress }];
  // 2026-03-09 : 7 jours sur 18 écoulés ≈ 39 % attendus
  assert.deepEqual(types(run({ thresholds, projects: at(30) })), []);
  const [gap] = run({ thresholds, projects: at(10) });
  assert.deepEqual([gap.type, gap.severity], ['project.progress', 'warning']);
  assert.deepEqual(types(run({ thresholds: { ...thresholds, progress: { gapPoints: 40 } }, projects: at(10) })), []);
  assert.deepEqual(
    types(run({ thresholds, projects: [{ id: PRJ, status: 'in_progress', progress: 0 }] })),
    [],
    'sans dates : pas d’avancement attendu',
  );
});
