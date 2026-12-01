/**
 * Contexte commun des services « documents » : identité, réglages, lecture autorisée, écriture transactionnelle, journal et
 * notifications. Aucune règle de cycle de vie ici (voir document-service / version / review / link).
 */
import { AppError } from '../../core/errors.js';
import { DEFAULT_DOCUMENT_SETTINGS, LIMITS, canAccessDocument, effectiveStatus, isDeleted } from './document-model.js';

export const notFound = () => new AppError('E_NOT_FOUND', 'Document introuvable ou non autorisé.');
export const invalid = (errors, prefix = 'Le document contient des erreurs : ') =>
  new AppError('E_VALIDATION', `${prefix}${Object.values(errors).join(' ')}`.trim(), { details: { errors } });
export const rule = (message) => new AppError('E_VALIDATION', message, { details: { errors: { status: message } } });

export function createDocumentContext({ repo, auth, audit, projectService, customFields, notifications, now = Date.now }) {
  const me = () => {
    const state = auth.state();
    return { id: state.user?.id ?? null, login: state.user?.login ?? null, role: state.profile };
  };
  const stamp = () => new Date(now()).toISOString();
  const today = () => stamp().slice(0, 10);
  const clone = (value) => structuredClone(value);

  const resources = () => projectService.listResources();
  /** Personne (ressource) associée au compte connecté, le cas échéant. */
  async function myResource() {
    const { login } = me();
    if (!login) return null;
    return (await resources()).find((r) => r.accountLogin === login) ?? null;
  }
  async function settings() {
    const { documentSettings } = await repo.snapshot();
    return { ...DEFAULT_DOCUMENT_SETTINGS, ...(documentSettings.find((s) => s.id === DEFAULT_DOCUMENT_SETTINGS.id) ?? {}) };
  }
  /** Projet visible par le profil (lève E_NOT_FOUND sinon : un projet réservé reste invisible). */
  const project = (projectId) => projectService.get(projectId);
  async function visibleProjects() {
    const { items } = await projectService.list({ includeArchived: true }, { page: 1, size: 1_000_000 });
    return new Map(items.map((p) => [p.id, p]));
  }

  const display = (doc) => ({ ...doc, displayStatus: effectiveStatus(doc, today()) });

  /** Lecture d'un document autorisé pour le profil (projet visible, confidentialité, suppression logique). */
  async function load(id) {
    const { documents } = await repo.snapshot();
    const doc = documents.find((d) => d.id === id);
    if (!doc || (isDeleted(doc) && me().role !== 'admin')) throw notFound();
    try {
      await project(doc.projectId);
    } catch {
      throw notFound();
    }
    const mine = await myResource();
    if (!canAccessDocument(doc, { role: me().role, resourceId: mine?.id ?? null })) throw notFound();
    return clone(doc);
  }

  const pushAudit = (doc, entry) => {
    doc.audit = [...(doc.audit ?? []), entry].slice(-LIMITS.audit);
  };

  /**
   * Modification transactionnelle d'un document : `change(copie, { stamp, actor })` retourne la nouvelle valeur ou lève une erreur.
   * L'écriture porte sur la version la plus récente du fichier (jamais sur une copie périmée).
   */
  async function mutate(id, change, { permission, action, reason } = {}) {
    let before;
    let after;
    const outcome = await repo.transact(
      (draft, { stamp: at, actor }) => {
        const index = draft.documents.findIndex((d) => d.id === id);
        if (index === -1) throw notFound();
        before = clone(draft.documents[index]);
        after = change(clone(before), { stamp: at, actor, documents: draft.documents });
        after.updatedAt = at;
        after.updatedBy = actor;
        if (action) pushAudit(after, { at, actorId: actor, action, ...(reason ? { reason } : {}) });
        draft.documents[index] = after;
      },
      { permission },
    );
    return { before, after, status: outcome.status };
  }

  const log = (action, doc, extra = {}) =>
    audit.record({ action, actorId: me().id, objectType: 'document', objectId: doc.id, projectId: doc.projectId, ...extra });

  /** Personnes → identifiants de connexion (notifications ciblées) ; repli sur les rôles pour les personnes sans compte associé. */
  async function recipientsOf(resourceIds) {
    const people = await resources();
    const logins = new Set();
    let fallback = false;
    for (const id of new Set(resourceIds.filter(Boolean))) {
      const person = people.find((r) => r.id === id);
      if (person?.accountLogin) logins.add(person.accountLogin);
      else fallback = true;
    }
    return { involvedLogins: [...logins], involvedRoles: fallback ? ['manager', 'admin'] : [] };
  }
  /** Notification interne : jamais bloquante (l'action métier ne dépend pas de sa réussite). */
  async function notify(event, doc, message, resourceIds) {
    try {
      if (!notifications) return;
      await notifications.emit(event, { projectId: doc.projectId, message, ...(await recipientsOf(resourceIds)) });
    } catch {
      /* notification accessoire */
    }
  }

  return {
    me,
    stamp,
    today,
    clone,
    resources,
    myResource,
    settings,
    project,
    visibleProjects,
    display,
    load,
    mutate,
    log,
    notify,
    customFields,
    repo,
    auth,
    audit,
    projectService,
    now,
  };
}
