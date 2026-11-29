/**
 * Contexte commun des services « communication » : identité, projets visibles, personnes, écriture transactionnelle par
 * enregistrement, journal et notifications. Aucune règle de cycle de vie ici (voir communication-service et les autres).
 */
import { AppError } from '../../core/errors.js';
import { LIMITS } from './communication-model.js';

export const notFound = (what = 'Élément') => new AppError('E_NOT_FOUND', `${what} introuvable ou non autorisé.`);
export const invalid = (errors, prefix = '') =>
  new AppError('E_VALIDATION', `${prefix}${Object.values(errors).join(' ')}`.trim(), { details: { errors } });
export const rule = (message, field = 'status') => new AppError('E_VALIDATION', message, { details: { errors: { [field]: message } } });

export function createCommunicationContext({ auth, audit, projectService, notifications, now = Date.now }) {
  const me = () => {
    const state = auth.state();
    return { id: state.user?.id ?? null, login: state.user?.login ?? null, role: state.profile };
  };
  const stamp = () => new Date(now()).toISOString();
  const today = () => stamp().slice(0, 10);
  const clone = (value) => structuredClone(value);
  const resources = () => projectService.listResources();
  async function myResource() {
    const { login } = me();
    if (!login) return null;
    return (await resources()).find((r) => r.accountLogin === login) ?? null;
  }
  /** Projet visible par le profil (lève E_NOT_FOUND sinon : un projet réservé reste invisible). */
  const project = (projectId) => projectService.get(projectId);
  async function visibleProjects() {
    const { items } = await projectService.list({ includeArchived: true }, { page: 1, size: 1_000_000 });
    return new Map(items.map((p) => [p.id, p]));
  }
  const pushAudit = (record, entry) => {
    record.audit = [...(record.audit ?? []), entry].slice(-LIMITS.audit);
  };

  /**
   * Modification transactionnelle d'un enregistrement : `change(copie, { stamp, actor, all })` retourne la nouvelle valeur ou
   * lève une erreur. L'écriture porte sur la version la plus récente du fichier.
   */
  async function mutate(repo, collection, id, change, { permission, action, reason } = {}) {
    let before;
    let after;
    const outcome = await repo.transact(
      (draft, { stamp: at, actor }) => {
        const index = draft[collection].findIndex((r) => r.id === id);
        if (index === -1) throw notFound();
        before = clone(draft[collection][index]);
        after = change(clone(before), { stamp: at, actor, all: draft[collection] });
        after.updatedAt = at;
        after.updatedBy = actor;
        if (action) pushAudit(after, { at, actorId: actor, action, ...(reason ? { reason } : {}) });
        draft[collection][index] = after;
      },
      { permission },
    );
    return { before, after, status: outcome.status };
  }

  const log = (action, record, extra = {}) =>
    audit.record({
      action,
      actorId: me().id,
      objectType: extra.objectType ?? 'communication',
      objectId: record.id,
      projectId: record.projectId,
      ...extra,
    });

  /** Personnes → identifiants de connexion ; repli sur les rôles pour les personnes sans compte associé. */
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
  async function notify(event, projectId, message, resourceIds) {
    try {
      if (!notifications) return;
      await notifications.emit(event, { projectId, message, ...(await recipientsOf(resourceIds)) });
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
    project,
    visibleProjects,
    mutate,
    pushAudit,
    log,
    notify,
    auth,
    audit,
    projectService,
    now,
  };
}
