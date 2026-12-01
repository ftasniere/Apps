/**
 * Rapports du portefeuille (avancement, risques, budget, décisions) et comparaison de périodes. Fonctions PURES :
 * un rapport est un document structuré { kpis, tables, charts } généré depuis les données (rien n'est stocké),
 * consommé tel quel par l'écran et par les exports CSV / JSON / PDF.
 */
import { AppError } from '../../core/errors.js';
import { DECISION_STATUSES } from '../governance/decision-service.js';
import { levelOf, resolveMatrix } from '../governance/risk-matrix.js';
import { HEALTH, STATUSES, formatMoney, labelOf } from '../projects/project-model.js';
import { isLate } from '../projects/project-filters.js';

export const REPORT_TYPES = Object.freeze(
  [
    { code: 'progress', label: 'Rapport d’avancement' },
    { code: 'risks', label: 'Rapport de risques' },
    { code: 'budget', label: 'Rapport budgétaire' },
    { code: 'decisions', label: 'Rapport de décisions' },
  ].map((t) => Object.freeze(t)),
);

const DAY = 86_400_000;
const days = (from, to) => Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / DAY);
const pct = (n) => (n === null || n === undefined ? '—' : `${n} %`);
const kpi = (id, label, value, tone) => ({ id, label, value, ...(tone ? { tone } : {}) });
const byCode = (a, b) => String(a.code).localeCompare(String(b.code), 'fr', { numeric: true });

function statusChart(rows) {
  const counts = new Map();
  for (const r of rows) counts.set(r.project.status, (counts.get(r.project.status) ?? 0) + 1);
  const series = STATUSES.filter((s) => counts.has(s.code)).map((s) => ({ label: s.label, value: counts.get(s.code) }));
  return {
    id: 'status',
    type: 'bars',
    title: 'Projets par statut',
    description: series.length ? series.map((s) => `${s.label} : ${s.value}`).join(' ; ') : 'Aucun projet.',
    series,
  };
}

const scoped = (list, ids) => list.filter((x) => !x.deletedAt && ids.has(x.projectId));

function progressReport(s) {
  const { kpis, today } = s;
  const live = s.rows.filter((r) => r.project.status !== 'archived');
  const rows = live
    .map(({ project: p }) => ({
      code: p.code,
      name: p.name,
      status: labelOf(STATUSES, p.status),
      progress: p.progress ?? 0,
      plannedEnd: p.plannedEnd ?? '',
      late: isLate(p, today) ? 'Oui' : 'Non',
      health: p.health ? labelOf(HEALTH, p.health) : '',
      manager: s.resourceNames?.get(p.managerId) ?? '—',
    }))
    .sort(byCode);
  return {
    kpis: [
      kpi('total', 'Projets', kpis.total),
      kpi('weighted', 'Avancement moyen pondéré', pct(kpis.progress.weighted)),
      kpi('late', 'Projets en retard', kpis.late, kpis.late ? 'danger' : 'success'),
      kpi('atRisk', 'Projets à risque', kpis.atRisk, kpis.atRisk ? 'warning' : 'success'),
      kpi('milestones', 'Jalons réalisés', pct(kpis.milestones.rate)),
    ],
    tables: [
      {
        id: 'projects',
        title: 'Avancement par projet',
        columns: [
          { key: 'code', label: 'Code' },
          { key: 'name', label: 'Projet' },
          { key: 'status', label: 'Statut' },
          { key: 'progress', label: 'Avancement (%)', numeric: true },
          { key: 'plannedEnd', label: 'Fin prévue' },
          { key: 'late', label: 'En retard' },
          { key: 'health', label: 'Santé' },
          { key: 'manager', label: 'Responsable' },
        ],
        rows,
      },
    ],
    charts: [
      statusChart(live),
      {
        id: 'progress',
        type: 'bars',
        title: 'Avancement par projet (%)',
        description: rows.map((r) => `${r.code} : ${r.progress} %`).join(' ; ') || 'Aucun projet.',
        series: rows.map((r) => ({ label: r.code, value: r.progress })),
        max: 100,
      },
    ],
  };
}

function risksReport(s) {
  const matrix = resolveMatrix(s.matrix);
  const names = new Map(s.rows.map((r) => [r.project.id, r.project.name]));
  const rows = scoped(s.risks, new Set(names.keys()))
    .filter((r) => r.status !== 'closed' && r.kind !== 'opportunity')
    .sort((a, b) => b.criticality - a.criticality || String(a.title).localeCompare(String(b.title), 'fr'))
    .map((r) => ({
      project: names.get(r.projectId),
      title: r.title,
      criticality: r.criticality,
      level: levelOf(matrix, r.criticality).label,
      probability: r.probability,
      impact: r.impact,
      status: r.status === 'in_progress' ? 'En traitement' : r.status === 'occurred' ? 'Survenu' : 'Ouvert',
      owner: s.resourceNames?.get(r.ownerId) ?? '—',
    }));
  const counts = new Map();
  for (const r of rows) counts.set(r.level, (counts.get(r.level) ?? 0) + 1);
  const series = matrix.levels.map((l) => ({ label: l.label, value: counts.get(l.label) ?? 0 })).reverse();
  return {
    kpis: [
      kpi('open', 'Risques ouverts', rows.length),
      kpi('critical', 'Risques critiques', s.kpis.criticalRisks, s.kpis.criticalRisks ? 'danger' : 'success'),
      kpi('atRisk', 'Projets à risque', s.kpis.atRisk, s.kpis.atRisk ? 'warning' : 'success'),
    ],
    tables: [
      {
        id: 'risks',
        title: 'Risques ouverts',
        columns: [
          { key: 'project', label: 'Projet' },
          { key: 'title', label: 'Risque' },
          { key: 'criticality', label: 'Criticité', numeric: true },
          { key: 'level', label: 'Niveau' },
          { key: 'probability', label: 'Probabilité', numeric: true },
          { key: 'impact', label: 'Impact', numeric: true },
          { key: 'status', label: 'Statut' },
          { key: 'owner', label: 'Responsable' },
        ],
        rows,
      },
    ],
    charts: [
      {
        id: 'levels',
        type: 'bars',
        title: 'Risques par niveau',
        description: series.map((x) => `${x.label} : ${x.value}`).join(' ; '),
        series,
      },
    ],
  };
}

function budgetReport(s) {
  const rows = s.rows
    .filter((r) => r.project.status !== 'archived' && r.project.budget)
    .map(({ project: p }) => {
      const b = p.budget;
      const currency = b.planned?.currency ?? b.committed?.currency ?? b.spent?.currency ?? '';
      const planned = b.planned?.amountMinor ?? 0;
      return {
        code: p.code,
        name: p.name,
        currency,
        planned,
        committed: b.committed?.amountMinor ?? 0,
        spent: b.spent?.amountMinor ?? 0,
        remaining: planned - (b.spent?.amountMinor ?? 0),
        variance: planned - (b.committed?.amountMinor ?? 0),
      };
    })
    .sort(byCode);
  const kpis = [];
  for (const [currency, t] of Object.entries(s.kpis.budget)) {
    const money = (n) => formatMoney({ amountMinor: n, currency });
    kpis.push(
      kpi(`planned-${currency}`, `Budget prévu (${currency})`, money(t.planned)),
      kpi(`committed-${currency}`, `Budget engagé (${currency})`, money(t.committed)),
      kpi(`spent-${currency}`, `Budget consommé (${currency})`, money(t.spent)),
      kpi(`remaining-${currency}`, `Budget restant (${currency})`, money(t.remaining), t.remaining < 0 ? 'danger' : undefined),
      kpi(`variance-${currency}`, `Écart budget (${currency})`, money(t.variance), t.variance < 0 ? 'danger' : 'success'),
    );
  }
  if (!kpis.length) kpis.push(kpi('none', 'Budget', 'Aucun budget renseigné'));
  const money = ['planned', 'committed', 'spent', 'remaining', 'variance'].map((key, i) => ({
    key,
    label: ['Prévu', 'Engagé', 'Consommé', 'Restant', 'Écart'][i],
    numeric: true,
    format: 'money',
  }));
  const series = rows.filter((r) => r.planned > 0).map((r) => ({ label: r.code, value: Math.round((r.spent / r.planned) * 100) }));
  return {
    kpis,
    tables: [
      {
        id: 'budget',
        title: 'Budget par projet',
        columns: [{ key: 'code', label: 'Code' }, { key: 'name', label: 'Projet' }, { key: 'currency', label: 'Devise' }, ...money],
        rows,
      },
    ],
    charts: [
      {
        id: 'consumption',
        type: 'bars',
        title: 'Budget consommé (% du prévu)',
        description: series.map((x) => `${x.label} : ${x.value} %`).join(' ; ') || 'Aucun budget.',
        series,
        max: 100,
      },
    ],
  };
}

function decisionsReport(s) {
  const names = new Map(s.rows.map((r) => [r.project.id, r.project.name]));
  const label = (code) => DECISION_STATUSES.find((d) => d.code === code)?.label ?? code;
  const list = scoped(s.decisions, new Set(names.keys()));
  const rows = list
    .map((d) => ({
      project: names.get(d.projectId),
      subject: d.subject,
      status: label(d.status),
      createdAt: (d.createdAt ?? '').slice(0, 10),
      ageDays: d.status === 'pending' && d.createdAt ? days(d.createdAt, s.today) : null,
      decidedAt: (d.decidedAt ?? '').slice(0, 10),
      _pending: d.status === 'pending',
    }))
    .sort(
      (a, b) => Number(b._pending) - Number(a._pending) || (b.ageDays ?? 0) - (a.ageDays ?? 0) || b.createdAt.localeCompare(a.createdAt),
    )
    .map(({ _pending, ...row }) => row);
  const count = (code) => list.filter((d) => d.status === code).length;
  const series = DECISION_STATUSES.map((d) => ({ label: d.label, value: count(d.code) }));
  return {
    kpis: [
      kpi('pending', 'Décisions en attente', count('pending'), count('pending') ? 'warning' : 'success'),
      kpi('approved', 'Approuvées', count('approved')),
      kpi('rejected', 'Rejetées', count('rejected')),
      kpi('deferred', 'Reportées', count('deferred')),
    ],
    tables: [
      {
        id: 'decisions',
        title: 'Décisions',
        columns: [
          { key: 'project', label: 'Projet' },
          { key: 'subject', label: 'Sujet' },
          { key: 'status', label: 'Statut' },
          { key: 'createdAt', label: 'Créée le' },
          { key: 'ageDays', label: 'Ancienneté (jours)', numeric: true },
          { key: 'decidedAt', label: 'Décidée le' },
        ],
        rows,
      },
    ],
    charts: [
      {
        id: 'status',
        type: 'bars',
        title: 'Décisions par statut',
        description: series.map((x) => `${x.label} : ${x.value}`).join(' ; '),
        series,
      },
    ],
  };
}

const BUILDERS = { progress: progressReport, risks: risksReport, budget: budgetReport, decisions: decisionsReport };

/** @param {string} type progress | risks | budget | decisions */
export function buildReport(type, scope, { generatedAt = new Date().toISOString() } = {}) {
  const build = BUILDERS[type];
  if (!build) throw new Error(`Type de rapport inconnu : ${type}`);
  return {
    type,
    title: REPORT_TYPES.find((t) => t.code === type).label,
    generatedAt,
    scopeLabel: scope.scopeLabel ?? '',
    filters: scope.filters ?? {},
    projectCount: scope.rows.length,
    ...build(scope),
  };
}

// ---- Situations figées et comparaison de périodes ----

/** Copie compacte des indicateurs d'une situation (la charge détaillée par personne n'est pas conservée). */
export function snapshotOf(kpis, meta) {
  const { workload: _workload, ...rest } = kpis;
  return { ...meta, kpis: structuredClone(rest) };
}

const TREND = (delta) => (delta === null ? null : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat');

export function compareSnapshots(before, after) {
  const rows = [];
  const add = (id, label, a, b, extra = {}) => {
    const x = a ?? null;
    const y = b ?? null;
    const delta = x === null || y === null ? null : Math.round((y - x) * 100) / 100;
    rows.push({ id, label, before: x, after: y, delta, trend: TREND(delta), ...extra });
  };
  const b = before.kpis;
  const a = after.kpis;
  add('total', 'Projets', b.total, a.total);
  for (const s of STATUSES) {
    const x = b.byStatus?.[s.code] ?? 0;
    const y = a.byStatus?.[s.code] ?? 0;
    if (x || y) add(`status-${s.code}`, `Projets : ${s.label}`, x, y);
  }
  add('late', 'Projets en retard', b.late, a.late);
  add('atRisk', 'Projets à risque', b.atRisk, a.atRisk);
  add('criticalRisks', 'Risques critiques', b.criticalRisks, a.criticalRisks);
  add('pendingDecisions', 'Décisions en attente', b.pendingDecisions, a.pendingDecisions);
  add('weightedProgress', 'Avancement pondéré (%)', b.progress?.weighted, a.progress?.weighted);
  add('milestonesRate', 'Jalons réalisés (%)', b.milestones?.rate, a.milestones?.rate);
  add('strategicValue', 'Valeur stratégique', b.strategicValue, a.strategicValue);
  for (const currency of new Set([...Object.keys(b.budget ?? {}), ...Object.keys(a.budget ?? {})])) {
    for (const [key, label] of [
      ['planned', 'prévu'],
      ['committed', 'engagé'],
      ['spent', 'consommé'],
      ['remaining', 'restant'],
      ['variance', 'écart'],
    ])
      add(`${key}-${currency}`, `Budget ${label} (${currency})`, b.budget?.[currency]?.[key], a.budget?.[currency]?.[key], {
        currency,
        money: true,
      });
  }
  const meta = ({ id, label, at }) => ({ id, label, at });
  return { from: meta(before), to: meta(after), rows };
}

/**
 * Service de génération : un rapport est calculé à la volée sur le périmètre filtré (projets visibles du profil) ;
 * `build` ne journalise pas (utilisé par les exports), `generate` journalise la génération.
 */
export function createReportService({ analyse, describeScope, auth, audit, now = Date.now }) {
  const actor = () => auth.state().user?.id ?? null;
  async function build(type, criteria = {}) {
    auth.assertCan('projects.read');
    if (!REPORT_TYPES.some((t) => t.code === type))
      throw new AppError('E_VALIDATION', 'Type de rapport inconnu.', { details: { errors: { type: 'Type de rapport inconnu.' } } });
    const { scope, rows, kpis, resourceNames } = await analyse(criteria);
    return buildReport(
      type,
      {
        rows,
        kpis,
        risks: scope.risks,
        decisions: scope.decisions,
        tasks: scope.tasks,
        milestones: scope.milestones,
        matrix: scope.matrix,
        resourceNames,
        today: scope.today,
        filters: criteria,
        scopeLabel: await describeScope(criteria),
      },
      { generatedAt: new Date(now()).toISOString() },
    );
  }
  return {
    types: REPORT_TYPES,
    build,
    async generate(type, criteria = {}) {
      const report = await build(type, criteria);
      await audit.record({
        action: 'report.generate',
        actorId: actor(),
        objectType: 'report',
        objectId: type,
        newValue: { report: type, filters: criteria, rows: report.projectCount, profile: auth.state().profile },
      });
      return report;
    },
  };
}
