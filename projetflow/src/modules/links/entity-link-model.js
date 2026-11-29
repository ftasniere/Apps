/**
 * Modèle des liens entre objets (fonctions PURES). Un lien est TOUJOURS une référence par identifiant `{ type, id }` portée par
 * l'objet propriétaire (document, communication, réunion, fiche méthode…) : aucune donnée n'est copiée d'un module à l'autre, les
 * libellés, statuts et dates sont relus à l'affichage.
 */

export const ENTITY_TYPES = Object.freeze(
  [
    { code: 'project', label: 'Projet', module: 'projects' },
    { code: 'task', label: 'Tâche', module: 'planning' },
    { code: 'milestone', label: 'Jalon', module: 'planning' },
    { code: 'risk', label: 'Risque', module: 'governance' },
    { code: 'decision', label: 'Décision', module: 'governance' },
    { code: 'change', label: 'Demande de changement', module: 'governance' },
    { code: 'committee', label: 'Comité de pilotage', module: 'governance' },
    { code: 'document', label: 'Document', module: 'documents' },
    { code: 'communication', label: 'Communication', module: 'communication' },
    { code: 'meeting', label: 'Réunion', module: 'communication' },
    { code: 'weather', label: 'Météo', module: 'weather' },
    { code: 'methodology', label: 'Fiche méthode', module: 'methodology' },
  ].map((t) => Object.freeze(t)),
);
export const typeLabel = (code) => ENTITY_TYPES.find((t) => t.code === code)?.label ?? code;
export const isEntityType = (code) => ENTITY_TYPES.some((t) => t.code === code);

/** Groupes d'objets liés affichés dans les panneaux (un groupe par type d'objet lié). */
export const GROUPS = Object.freeze([
  'documents',
  'communications',
  'meetings',
  'decisions',
  'risks',
  'tasks',
  'milestones',
  'changes',
  'committees',
  'weathers',
  'methods',
]);
export const GROUP_OF = Object.freeze({
  document: 'documents',
  communication: 'communications',
  meeting: 'meetings',
  decision: 'decisions',
  risk: 'risks',
  task: 'tasks',
  milestone: 'milestones',
  change: 'changes',
  committee: 'committees',
  weather: 'weathers',
  methodology: 'methods',
});
export const emptyGroups = () => Object.fromEntries(GROUPS.map((g) => [g, []]));

/**
 * Itinéraire d'ouverture d'un objet. `focus` (type:id) permet à la page du projet de mettre l'objet en évidence.
 * Le type historique `meeting` des documents désigne un comité de pilotage OU une réunion : le résolveur tranche par l'identifiant.
 */
export function routeOf({ type, id, projectId }) {
  const base = `/projets/${projectId}`;
  switch (type) {
    case 'project':
      return { path: base, focus: null };
    case 'task':
    case 'milestone':
      return { path: `${base}/planning/tableau`, focus: `${type}:${id}` };
    case 'risk':
      return { path: `${base}/gouvernance/risques`, focus: `risk:${id}` };
    case 'decision':
      return { path: `${base}/gouvernance/decisions`, focus: `decision:${id}` };
    case 'change':
      return { path: `${base}/gouvernance/changements`, focus: `change:${id}` };
    case 'committee':
      return { path: `${base}/gouvernance/comite`, focus: `committee:${id}` };
    case 'document':
      return { path: `/documents/${id}`, focus: null };
    case 'communication':
      return { path: `/communication/${id}`, focus: null };
    case 'meeting':
      return { path: `/communication/reunions/${id}`, focus: null };
    case 'weather':
      return { path: `/meteo/${projectId}`, focus: `weather:${id}` };
    case 'methodology':
      return { path: `/methodes/${id}`, focus: null };
    default:
      return { path: base, focus: null };
  }
}

/** Références sortantes d'un objet propriétaire : `[{ type, id, projectId? }]` (lecture des seuls champs d'identifiants). */
export function refsOf(type, raw = {}) {
  const out = [];
  const add = (t, id, projectId) => {
    if (id) out.push({ type: t, id, ...(projectId ? { projectId } : {}) });
  };
  if (type === 'document' || type === 'communication') for (const l of raw.linkedEntities ?? []) add(l.type, l.id);
  if (type === 'meeting') {
    for (const a of raw.actions ?? []) add('task', a.taskId);
    for (const d of raw.decisions ?? []) add('decision', d.decisionId);
    add('committee', raw.linkedCommitteeId);
  }
  if (type === 'methodology') for (const o of raw.linkedObjects ?? []) add(o.kind, o.id, o.projectId);
  if (type === 'weather') add('project', raw.projectId);
  return out;
}

/** Classe un lien : `ok`, `deleted` (cible supprimée logiquement) ou `missing` (cible inexistante). */
export function classifyLink(targetIndex, { type, id }) {
  const found = targetIndex.get(`${type}:${id}`);
  if (!found) return 'missing';
  return found.deleted ? 'deleted' : 'ok';
}

/** Résumé d'un objet pour l'affichage : toujours relu depuis la source, jamais copié. */
export function summarize(type, record) {
  return {
    type,
    typeLabel: typeLabel(type),
    id: record.id,
    label: record.label,
    projectId: record.projectId ?? null,
    phase: record.phase ?? null,
    status: record.status ?? null,
    date: record.date ?? null,
    deleted: Boolean(record.deleted),
    restricted: Boolean(record.restricted),
    route: routeOf({ type, id: record.id, projectId: record.projectId }),
  };
}
