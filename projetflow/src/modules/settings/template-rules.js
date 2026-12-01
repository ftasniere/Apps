/**
 * Modèles de projet : phases, tâches, jalons, risques et documents réutilisables. Fonctions PURES (validation, synthèse,
 * plan d'application). Les durées sont relatives (jours ouvrés) : les dates sont calculées par le planning à l'application.
 */
import { PHASES, PRIORITIES, VISIBILITIES } from '../projects/project-model.js';
import { KINDS, strategiesFor } from '../governance/risk-model.js';
import { fitsScale } from '../governance/risk-matrix.js';
import { isModuleEnabled } from './config.js';

export const MAX_TASKS = 100;
const KEY = new RegExp('^[a-z][a-z0-9_-]{0,31}$');
const DEP_TYPES = ['FS', 'SS', 'FF', 'SF'];
/** Champs de projet que peut préremplir un modèle (jamais le statut, le code, les dates ni les personnes). */
export const PROJECT_DEFAULTS = Object.freeze([
  'priority',
  'phase',
  'visibility',
  'description',
  'objectives',
  'benefits',
  'scope',
  'exclusions',
  'deliverables',
  'acceptanceCriteria',
  'custom',
]);

export function validateTemplate(t, { matrix } = {}) {
  const problems = [];
  const name = String(t.name ?? '').trim();
  if (!name || name.length > 80) problems.push('Le nom du modèle est obligatoire (80 caractères maximum).');

  for (const key of Object.keys(t.project ?? {}))
    if (!PROJECT_DEFAULTS.includes(key)) problems.push(`Champ non autorisé dans un modèle : « ${key} ».`);
  const p = t.project ?? {};
  if (p.priority && !PRIORITIES.some((x) => x.code === p.priority))
    problems.push('Priorité inconnue dans les valeurs par défaut du projet.');
  if (p.phase && !PHASES.some((x) => x.code === p.phase)) problems.push('Phase de projet inconnue dans les valeurs par défaut.');
  if (p.visibility && !VISIBILITIES.some((x) => x.code === p.visibility)) problems.push('Visibilité inconnue dans les valeurs par défaut.');

  const lists = {
    phases: t.phases ?? [],
    tasks: t.tasks ?? [],
    milestones: t.milestones ?? [],
    risks: t.risks ?? [],
    documents: t.documents ?? [],
  };
  const labels = { phases: 'phases', tasks: 'tâches', milestones: 'jalons', risks: 'risques', documents: 'documents' };
  for (const [list, items] of Object.entries(lists)) {
    const seen = new Set();
    for (const item of items) {
      if (!KEY.test(item.key ?? ''))
        problems.push(`Clé invalide « ${item.key ?? ''} » (${labels[list]}) : lettres minuscules, chiffres, - ou _.`);
      else if (seen.has(item.key)) problems.push(`Clé en double « ${item.key} » (${labels[list]}).`);
      seen.add(item.key);
    }
  }
  const phaseKeys = new Set(lists.phases.map((x) => x.key));
  const taskKeys = new Set(lists.tasks.map((x) => x.key));
  for (const ph of lists.phases) if (!String(ph.name ?? '').trim()) problems.push(`Phase « ${ph.key} » : nom obligatoire.`);

  if (lists.tasks.length > MAX_TASKS) problems.push(`Trop de tâches (${MAX_TASKS} maximum par modèle).`);
  for (const task of lists.tasks) {
    const id = `Tâche « ${task.key} »`;
    if (!String(task.name ?? '').trim()) problems.push(`${id} : nom obligatoire.`);
    if (task.phaseKey && !phaseKeys.has(task.phaseKey)) problems.push(`${id} : phase inconnue « ${task.phaseKey} ».`);
    if (!Number.isInteger(task.durationDays) || task.durationDays < 1 || task.durationDays > 5000)
      problems.push(`${id} : durée entière de 1 à 5000 jours ouvrés.`);
    for (const dep of task.dependsOn ?? []) {
      if (dep.key === task.key) problems.push(`${id} : une tâche ne peut pas dépendre d’elle-même.`);
      else if (!taskKeys.has(dep.key)) problems.push(`${id} : prédécesseur inconnu « ${dep.key} ».`);
      if (dep.type !== undefined && !DEP_TYPES.includes(dep.type)) problems.push(`${id} : type de dépendance invalide « ${dep.type} ».`);
      if (dep.lagDays !== undefined && !Number.isInteger(dep.lagDays)) problems.push(`${id} : décalage entier attendu.`);
    }
  }
  // Cycles
  const edges = new Map(
    lists.tasks.map((x) => [x.key, (x.dependsOn ?? []).map((d) => d.key).filter((k) => taskKeys.has(k) && k !== x.key)]),
  );
  const state = new Map();
  let cyclic = false;
  const visit = (key) => {
    if (state.get(key) === 'done') return;
    if (state.get(key) === 'open') {
      cyclic = true;
      return;
    }
    state.set(key, 'open');
    for (const next of edges.get(key) ?? []) visit(next);
    state.set(key, 'done');
  };
  for (const key of edges.keys()) visit(key);
  if (cyclic) problems.push('Dépendance circulaire entre les tâches du modèle.');

  for (const m of lists.milestones) {
    if (!String(m.name ?? '').trim()) problems.push(`Jalon « ${m.key} » : nom obligatoire.`);
    for (const k of m.afterTasks ?? []) if (!taskKeys.has(k)) problems.push(`Jalon « ${m.key} » : tâche inconnue « ${k} ».`);
  }
  for (const r of lists.risks) {
    const id = `Risque « ${r.key} »`;
    if (!String(r.title ?? '').trim()) problems.push(`${id} : titre obligatoire.`);
    if (!KINDS.some((k) => k.code === r.kind)) problems.push(`${id} : type inconnu (risque ou opportunité).`);
    else if (r.strategy && !strategiesFor(r.kind).some((s) => s.code === r.strategy))
      problems.push(`${id} : stratégie incompatible avec ce type.`);
    if (matrix) {
      if (!fitsScale(matrix, r.probability, 1)) problems.push(`${id} : probabilité hors de l’échelle configurée.`);
      if (!fitsScale(matrix, 1, r.impact)) problems.push(`${id} : impact hors de l’échelle configurée.`);
    }
  }
  for (const d of lists.documents) if (!String(d.title ?? '').trim()) problems.push(`Document « ${d.key} » : titre obligatoire.`);
  return problems;
}

export const summarizeTemplate = (t) => ({
  phases: (t.phases ?? []).length,
  tasks: (t.tasks ?? []).length,
  milestones: (t.milestones ?? []).length,
  risks: (t.risks ?? []).length,
  documents: (t.documents ?? []).length,
});

/** Étapes de création, dans l'ordre d'exécution ; les modules désactivés sont ignorés avec un avertissement. */
export function applicationPlan(t, { modules = {} } = {}) {
  const steps = [];
  const warnings = [];
  const planning = isModuleEnabled(modules, 'planning');
  const governance = isModuleEnabled(modules, 'governance');
  const has = (t.phases?.length ?? 0) + (t.tasks?.length ?? 0) + (t.milestones?.length ?? 0) > 0;
  if (planning) {
    for (const x of t.phases ?? []) steps.push({ kind: 'phase', key: x.key, label: x.name });
    for (const x of t.tasks ?? []) steps.push({ kind: 'task', key: x.key, label: x.name });
    for (const x of t.tasks ?? [])
      for (const d of x.dependsOn ?? []) steps.push({ kind: 'dependency', key: `${d.key}>${x.key}`, label: `${d.key} → ${x.key}` });
    for (const x of t.milestones ?? []) steps.push({ kind: 'milestone', key: x.key, label: x.name });
  } else if (has) warnings.push('Module Planning désactivé : phases, tâches et jalons du modèle sont ignorés.');
  if (governance) for (const x of t.risks ?? []) steps.push({ kind: 'risk', key: x.key, label: x.title });
  else if (t.risks?.length) warnings.push('Module Gouvernance désactivé : les risques du modèle sont ignorés.');
  for (const x of t.documents ?? []) steps.push({ kind: 'document', key: x.key, label: x.title });
  return { steps, warnings };
}
