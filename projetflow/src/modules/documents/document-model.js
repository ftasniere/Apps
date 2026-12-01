/**
 * Modèle « Documentation projet » : vocabulaires, cycle de vie, versions, accès. Fonctions PURES (aucun accès aux données).
 * ProjetFlow ne stocke que des MÉTADONNÉES : les fichiers restent dans OneDrive, SharePoint ou Teams.
 */
import { canonicalize, sha256Hex } from '../../data/envelope.js';
import { PHASES } from '../projects/project-model.js';

const freeze = (items) => Object.freeze(items.map((i) => Object.freeze({ ...i })));

export const DOC_STATUSES = freeze([
  { code: 'draft', label: 'Brouillon' },
  { code: 'in_review', label: 'En revue' },
  { code: 'to_validate', label: 'À valider' },
  { code: 'validated', label: 'Validé' },
  { code: 'published', label: 'Publié' },
  { code: 'obsolete', label: 'Obsolète' },
  { code: 'archived', label: 'Archivé' },
  { code: 'deleted', label: 'Supprimé' },
]);
export const CONFIDENTIALITY_LEVELS = freeze([
  { code: 'public', label: 'Public', rank: 0 },
  { code: 'internal', label: 'Interne', rank: 1 },
  { code: 'restricted', label: 'Restreint', rank: 2 },
  { code: 'confidential', label: 'Confidentiel', rank: 3 },
]);
export const SOURCE_TYPES = freeze([
  { code: 'onedrive', label: 'Fichier OneDrive' },
  { code: 'sharepoint', label: 'Lien SharePoint' },
  { code: 'teams', label: 'Lien Teams' },
  { code: 'url', label: 'URL externe' },
]);
export const LINK_TYPES = freeze([
  { code: 'project', label: 'Projet' },
  { code: 'phase', label: 'Phase' },
  { code: 'milestone', label: 'Jalon' },
  { code: 'deliverable', label: 'Livrable' },
  { code: 'task', label: 'Tâche' },
  { code: 'risk', label: 'Risque' },
  { code: 'decision', label: 'Décision' },
  { code: 'change', label: 'Changement' },
  { code: 'meeting', label: 'Réunion' },
]);
export const REVIEW_STATUSES = freeze([
  { code: 'pending', label: 'En attente' },
  { code: 'accepted', label: 'Acceptée' },
  { code: 'refused', label: 'Refusée' },
  { code: 'needs_changes', label: 'À compléter' },
]);
/** Phases d'un projet (même vocabulaire que la fiche projet) : filtre et saisie de la phase d'un document. */
export const PHASES_FOR_FILTER = freeze(PHASES.map((p) => ({ value: p.code, label: p.label })));
export const LANGUAGES = freeze([
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'Anglais' },
]);

/** Types et catégories proposés tant que l'Administrateur n'a pas défini les siens (listes modifiables dans les réglages). */
export const DEFAULT_DOCUMENT_SETTINGS = Object.freeze({
  id: 'documents',
  types: freeze([
    { code: 'charter', label: 'Charte projet' },
    { code: 'business_case', label: 'Business case' },
    { code: 'project_plan', label: 'Plan de projet' },
    { code: 'communication_plan', label: 'Plan de communication' },
    { code: 'minutes', label: 'Compte rendu' },
    { code: 'progress_report', label: 'Rapport d’avancement' },
    { code: 'decision_record', label: 'PV de décision' },
    { code: 'risk_register', label: 'Registre des risques' },
    { code: 'deliverable', label: 'Livrable' },
    { code: 'closure_report', label: 'Bilan de clôture' },
    { code: 'other', label: 'Autre' },
  ]),
  categories: freeze([
    { code: 'management', label: 'Pilotage' },
    { code: 'technical', label: 'Technique' },
    { code: 'contractual', label: 'Contractuel' },
    { code: 'quality', label: 'Qualité' },
    { code: 'communication', label: 'Communication' },
  ]),
  allowPublishWithoutValidation: false,
  lockMinutes: 30,
  consultationLog: false,
  expiryWarningDays: 30,
});

/** Plafonds : bornent la taille de documents.json. */
export const LIMITS = Object.freeze({ comments: 200, versions: 100, indexedText: 20_000, audit: 100, title: 160, tags: 20 });

export const labelOf = (items, code) => items.find((i) => i.code === code)?.label ?? code ?? '—';
export const statusLabel = (code) => labelOf(DOC_STATUSES, code);

/** Transitions autorisées (hors suppression logique et archivage, gérés à part). */
export const TRANSITIONS = Object.freeze({
  draft: ['in_review'],
  in_review: ['to_validate', 'draft'],
  to_validate: ['validated', 'draft'],
  validated: ['published', 'draft'],
  published: ['obsolete'],
  obsolete: ['archived'],
  archived: ['draft'],
  deleted: [],
});
export const canTransition = (from, to) => (TRANSITIONS[from] ?? []).includes(to);
export const isFinal = (status) => status === 'deleted';
/** Un document supprimé logiquement reste dans le fichier mais n'apparaît plus. */
export const isDeleted = (doc) => doc.status === 'deleted' || Boolean(doc.deletedAt);

/** Statut AFFICHÉ : un document validé ou publié dont la date d'expiration est passée est signalé obsolète (sans réécriture). */
export function effectiveStatus(doc, today) {
  if (doc.expiresAt && today && doc.expiresAt < today && ['validated', 'published'].includes(doc.status)) return 'obsolete';
  return doc.status;
}
export const isExpired = (doc, today) => Boolean(doc.expiresAt && today && doc.expiresAt < today);
/** Expire bientôt (dans `days` jours) : sert à l'alerte de revue. */
export function expiresSoon(doc, today, days) {
  if (!doc.expiresAt || !today || doc.expiresAt < today) return false;
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + days);
  return doc.expiresAt <= limit.toISOString().slice(0, 10);
}

/**
 * Accès selon la confidentialité (règle d'interface et de service, PAS une barrière : voir docs/security-review.md V1).
 * Public et interne : tous. Restreint : Gestionnaire, Administrateur. Confidentiel : Administrateur et personnes impliquées.
 */
export function involvedIds(doc) {
  return new Set(
    [
      doc.authorId,
      doc.ownerId,
      doc.validatorId,
      doc.diffuserId,
      ...(doc.contributors ?? []),
      ...(doc.reviewers ?? []),
      ...(doc.distribution?.listIds ?? []),
    ].filter(Boolean),
  );
}
export function canAccessDocument(doc, { role, resourceId = null } = {}) {
  const level = doc.confidentiality ?? 'internal';
  if (level === 'public' || level === 'internal') return true;
  if (role === 'admin') return true;
  if (level === 'restricted') return role === 'manager';
  if (level === 'confidential') return role === 'manager' && Boolean(resourceId) && involvedIds(doc).has(resourceId);
  return false;
}

/** « 1.0 » → « 1.1 » (mineure) ou « 2.0 » (majeure). */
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

/** Champs décrivant une version (instantané de métadonnées, jamais de commentaires ni de revues). */
export const VERSIONED_FIELDS = Object.freeze([
  'title',
  'description',
  'type',
  'category',
  'phase',
  'language',
  'reference',
  'ownerId',
  'validatorId',
  'reviewers',
  'contributors',
  'tags',
  'keywords',
  'confidentiality',
  'retentionYears',
  'expiresAt',
  'sourceType',
  'sourceUrl',
  'sourcePath',
  'oneDriveItemId',
  'fileName',
  'fileSize',
  'mimeType',
  'checksum',
  'indexedText',
  'customFields',
]);

export function snapshotOf(doc, { at, byId = null, reason = '' } = {}) {
  const fields = {};
  for (const key of VERSIONED_FIELDS) if (doc[key] !== undefined) fields[key] = structuredClone(doc[key]);
  return { version: doc.version, status: doc.status, at, byId, reason, fields };
}

/** Écarts de métadonnées entre deux instantanés (le texte indexé n'est comparé que par sa taille). */
export function diffVersions(a, b) {
  const out = [];
  const keys = new Set([...Object.keys(a?.fields ?? {}), ...Object.keys(b?.fields ?? {})]);
  for (const key of [...keys].sort()) {
    const [from, to] = [a?.fields?.[key], b?.fields?.[key]];
    if (canonicalize(from ?? null) === canonicalize(to ?? null)) continue;
    out.push(
      key === 'indexedText'
        ? { field: key, from: `${String(from ?? '').length} car.`, to: `${String(to ?? '').length} car.` }
        : { field: key, from, to },
    );
  }
  return out;
}

/** Empreinte de signature : lie le document (identité, version, fichier, texte) à la décision de validation. */
export async function fingerprintOf(doc) {
  return `sha256:${await sha256Hex(
    canonicalize({
      id: doc.id,
      version: doc.version,
      title: doc.title,
      checksum: doc.checksum ?? null,
      sourceUrl: doc.sourceUrl ?? null,
      text: doc.indexedText ?? null,
    }),
  )}`;
}

export { newDocumentRecord } from '../../data/documents-defaults.js';

/** Itinéraire de l'objet lié (navigation croisée vers les autres modules). */
export function linkRoute({ type, projectId }) {
  const base = `/projets/${projectId}`;
  const routes = {
    project: base,
    deliverable: `${base}/cadrage`,
    phase: `${base}/planning/tableau`,
    task: `${base}/planning/tableau`,
    milestone: `${base}/planning/tableau`,
    risk: `${base}/gouvernance/risques`,
    decision: `${base}/gouvernance/decisions`,
    change: `${base}/gouvernance/changements`,
    meeting: `${base}/gouvernance/comite`,
  };
  return routes[type] ?? base;
}
