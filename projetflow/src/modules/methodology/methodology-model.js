/**
 * Modèle « Boîte à outils méthodologique » : taxonomie PAR DÉFAUT (modifiable par l'Administrateur), cycle de vie, versions,
 * contenu en BLOCS JSON (jamais de HTML), accès selon le profil. Fonctions PURES (aucun accès aux données).
 * Les listes ci-dessous ne sont que des valeurs par défaut : la taxonomie réelle vit dans methodology-taxonomy.json.
 */
import { canonicalize } from '../../data/envelope.js';

const freeze = (items) => Object.freeze(items.map((i) => Object.freeze({ ...i })));
const item = (code, label, extra = {}) => ({ code, label, active: true, ...extra });

export const DEFAULT_TAXONOMY = Object.freeze({
  phases: freeze([
    item('framing', 'Cadrage'),
    item('launch', 'Lancement'),
    item('planning', 'Planification'),
    item('execution', 'Réalisation'),
    item('monitoring', 'Suivi'),
    item('closure', 'Clôture'),
    item('improvement', 'Amélioration continue'),
  ]),
  categories: freeze([
    item('governance', 'Gouvernance'),
    item('planning', 'Planning'),
    item('risks', 'Risques'),
    item('quality', 'Qualité'),
    item('budget', 'Budget'),
    item('communication', 'Communication'),
    item('stakeholders', 'Parties prenantes'),
    item('changes', 'Changements'),
    item('resources', 'Ressources'),
    item('documentation', 'Documentation'),
    item('agility', 'Agilité'),
    item('improvement', 'Amélioration continue'),
  ]),
  types: freeze([
    item('method', 'Méthode'),
    item('template', 'Modèle'),
    item('checklist', 'Checklist'),
    item('tool', 'Outil'),
    item('document_template', 'Modèle de document'),
    item('procedure', 'Procédure'),
    item('good_practice', 'Bonne pratique'),
    item('lessons_learned', 'Retour d’expérience'),
  ]),
  maturityLevels: freeze([item('basic', 'Débutant'), item('intermediate', 'Intermédiaire'), item('advanced', 'Expert')]),
  roles: freeze([
    item('sponsor', 'Sponsor'),
    item('project_manager', 'Chef de projet'),
    item('pmo', 'PMO'),
    item('team', 'Équipe projet'),
    item('steering_committee', 'Comité de pilotage'),
    item('stakeholder', 'Partie prenante'),
  ]),
  standards: freeze([
    item('pmbok', 'PMBOK'),
    item('prince2', 'PRINCE2'),
    item('iso_21502', 'ISO 21502'),
    item('iso_31000', 'ISO 31000'),
    item('agile', 'Agilité'),
    item('other', 'Autre référentiel'),
  ]),
  tools: freeze([]),
  deliverables: freeze([]),
  tags: freeze([]),
});
export const TAXONOMY_LISTS = Object.freeze(Object.keys(DEFAULT_TAXONOMY));
export const TAXONOMY_LABELS = Object.freeze({
  phases: 'Phases',
  categories: 'Catégories',
  types: 'Types de fiche',
  maturityLevels: 'Niveaux de maturité',
  roles: 'Rôles',
  standards: 'Normes et référentiels',
  tools: 'Outils',
  deliverables: 'Livrables',
  tags: 'Tags',
});
/** Phases d'un projet (project-model) → phases méthodologiques proposées par défaut. */
export const DEFAULT_PHASE_MAPPING = Object.freeze({
  start: Object.freeze(['framing', 'launch']),
  initiation: Object.freeze(['planning']),
  execution: Object.freeze(['execution', 'monitoring']),
  closing: Object.freeze(['closure', 'improvement']),
});
/** Types de documents (documents.json › documentSettings) attendus par phase de PROJET : sert aux « documents manquants ». */
export const DEFAULT_EXPECTED_DOCUMENTS = Object.freeze({
  start: Object.freeze(['charter', 'business_case']),
  initiation: Object.freeze(['project_plan', 'communication_plan', 'risk_register']),
  execution: Object.freeze(['progress_report']),
  closing: Object.freeze(['closure_report']),
});

export const STATUSES = freeze([
  { code: 'draft', label: 'Brouillon' },
  { code: 'in_review', label: 'En revue' },
  { code: 'to_validate', label: 'À valider' },
  { code: 'validated', label: 'Validée' },
  { code: 'published', label: 'Publiée' },
  { code: 'obsolete', label: 'Obsolète' },
  { code: 'archived', label: 'Archivée' },
  { code: 'deleted', label: 'Supprimée' },
]);
/** Fiches visibles d'un Utilisateur : publiées ou obsolètes (consultables, signalées). */
export const PUBLIC_STATUSES = Object.freeze(['published', 'obsolete']);
export const TRANSITIONS = Object.freeze({
  draft: ['in_review'],
  in_review: ['to_validate', 'draft'],
  to_validate: ['validated', 'draft'],
  validated: ['published', 'draft'],
  published: ['obsolete', 'draft'],
  obsolete: ['archived', 'draft'],
  archived: ['draft'],
  deleted: [],
});
export const canTransition = (from, to) => (TRANSITIONS[from] ?? []).includes(to);
export const REVIEW_STATUSES = freeze([
  { code: 'pending', label: 'En attente' },
  { code: 'accepted', label: 'Acceptée' },
  { code: 'refused', label: 'Refusée' },
  { code: 'needs_changes', label: 'À compléter' },
]);
export const LANGUAGES = freeze([
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'Anglais' },
]);
export const LINK_KINDS = freeze([
  { code: 'document', label: 'Document' },
  { code: 'template', label: 'Modèle' },
  { code: 'tool', label: 'Outil' },
  { code: 'resource', label: 'Ressource externe' },
]);
/** Objets créés depuis une fiche (traçabilité). */
export const OBJECT_KINDS = freeze([
  { code: 'task', label: 'Tâche' },
  { code: 'risk', label: 'Risque' },
  { code: 'decision', label: 'Décision' },
  { code: 'document', label: 'Document' },
]);
export const BLOCK_TYPES = freeze([
  { code: 'paragraph', label: 'Paragraphe' },
  { code: 'heading', label: 'Titre' },
  { code: 'list', label: 'Liste' },
  { code: 'note', label: 'Remarque' },
]);

export const DEFAULT_SETTINGS = Object.freeze({
  id: 'methodology',
  allowPublishWithoutValidation: false,
  minReviewers: 1,
  lockMinutes: 30,
  reviewIntervalMonths: 12,
  /** Restrictions de droits (jamais d'élargissement) : rôles autorisés par action, dans la limite de la matrice figée. */
  allowedRoles: Object.freeze({
    create: Object.freeze(['manager', 'admin']),
    update: Object.freeze(['manager', 'admin']),
    review: Object.freeze(['manager', 'admin']),
    validate: Object.freeze(['manager', 'admin']),
    publish: Object.freeze(['manager', 'admin']),
    delete: Object.freeze(['admin']),
  }),
});
export const RESTRICTABLE_ACTIONS = Object.freeze(['create', 'update', 'review', 'validate', 'publish', 'delete']);

export const LIMITS = Object.freeze({
  title: 160,
  short: 400,
  list: 50,
  item: 400,
  step: 60,
  blocks: 100,
  blockText: 4000,
  links: 30,
  keywords: 30,
  tags: 20,
  versions: 100,
  comments: 200,
  audit: 100,
  usageLinks: 200,
});

export const labelOf = (items, code) => items.find((i) => i.code === code)?.label ?? code ?? '—';

// --- Accès ---------------------------------------------------------------------------------------------------------------------------------
/** Un Utilisateur ne voit que les fiches publiées ou obsolètes ; les Gestionnaires et Administrateurs voient tout (sauf supprimées : Administrateur). */
export function canSeeCard(card, role) {
  if (card.status === 'deleted' || card.deletedAt) return role === 'admin';
  if (role === 'manager' || role === 'admin') return true;
  return PUBLIC_STATUSES.includes(card.status);
}
/** Fiche « à revoir » : date de revue dépassée (le statut stocké ne change pas). */
export const reviewDue = (card, today) =>
  Boolean(card.reviewDueAt && card.reviewDueAt < today && ['published', 'validated'].includes(card.status));
export function nextReviewDate(from, months) {
  const d = new Date(`${from.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

// --- Versions ----------------------------------------------------------------------------------------------------------------------------
export function nextVersion(version = '1.0', kind = 'minor') {
  const [major, minor] = String(version)
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  return kind === 'major' ? `${major + 1}.0` : `${major}.${minor + 1}`;
}
const versionKey = (v) =>
  String(v)
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
export const compareVersions = (a, b) => {
  const [x, y] = [versionKey(a), versionKey(b)];
  return x[0] - y[0] || x[1] - y[1];
};
/** Champs décrivant une version (contenu et métadonnées ; jamais commentaires, revues, verrou ni statistiques). */
export const VERSIONED_FIELDS = Object.freeze([
  'title',
  'shortDescription',
  'longDescription',
  'language',
  'phase',
  'relatedPhases',
  'category',
  'type',
  'maturityLevel',
  'targetRoles',
  'objectives',
  'whenToUse',
  'inputs',
  'outputs',
  'steps',
  'roles',
  'rules',
  'pitfalls',
  'successCriteria',
  'keywords',
  'tags',
  'deliverables',
  'tools',
  'standards',
  'references',
  'linkedTemplates',
  'linkedDocuments',
  'relatedMethodCards',
  'customFields',
]);
export function snapshotOf(card, { at, byId = null, reason = '' } = {}) {
  const fields = {};
  for (const key of VERSIONED_FIELDS) if (card[key] !== undefined) fields[key] = structuredClone(card[key]);
  return { version: card.version, status: card.status, at, byId, reason, fields };
}
export function diffVersions(a, b) {
  const out = [];
  const keys = new Set([...Object.keys(a?.fields ?? {}), ...Object.keys(b?.fields ?? {})]);
  for (const key of [...keys].sort()) {
    const [from, to] = [a?.fields?.[key], b?.fields?.[key]];
    if (canonicalize(from ?? null) !== canonicalize(to ?? null)) out.push({ field: key, from, to });
  }
  return out;
}

// --- Contenu en blocs ---------------------------------------------------------------------------------------------------------------------
/** Texte brut d'un contenu en blocs (recherche, export, aperçu) : aucun HTML n'est jamais produit. */
export function blocksToText(blocks = []) {
  return blocks
    .map((b) => (b.type === 'list' ? (b.items ?? []).map((i) => `- ${i}`).join('\n') : (b.text ?? '')))
    .filter(Boolean)
    .join('\n');
}
/** Texte indexé d'une fiche pour la recherche plein texte. */
export function contentText(card) {
  return [
    blocksToText(card.longDescription),
    ...(card.steps ?? []).map((s) => `${s.title} ${s.description ?? ''}`),
    ...(card.roles ?? []).map((r) => `${r.role} ${r.responsibility ?? ''}`),
    ...(card.inputs ?? []),
    ...(card.outputs ?? []),
    ...(card.rules ?? []),
    ...(card.pitfalls ?? []),
    ...(card.successCriteria ?? []),
    ...(card.whenToUse ?? []),
  ].join('\n');
}
