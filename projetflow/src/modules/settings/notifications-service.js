/**
 * Notifications internes (aucun serveur : pas d'e-mail). Les règles « événement → destinataires » sont réglées par
 * l'Administrateur ; chaque notification est un enregistrement partagé (settings.json › notifications) visible par
 * les rôles ou les personnes visées. Une notification ne bloque jamais l'action qui l'a produite.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { captureInto } from './config-versions.js';

export const EVENTS = Object.freeze(
  [
    { code: 'approval.requested', label: 'Demande d’approbation d’une transition' },
    { code: 'approval.decided', label: 'Décision sur une demande d’approbation' },
    { code: 'project.transition', label: 'Changement de statut d’un projet' },
    { code: 'template.applied', label: 'Modèle de projet appliqué' },
    { code: 'alert.critical', label: 'Alerte critique' },
  ].map((e) => Object.freeze(e)),
);
const ROLES = ['manager', 'admin'];
export const MAX_NOTIFICATIONS = 200;
export const RULES_ID = 'rules';

export const DEFAULT_RULES = Object.freeze([
  Object.freeze({ id: 'rule-approval-requested', event: 'approval.requested', roles: [], toApprovers: true, enabled: true }),
  Object.freeze({ id: 'rule-approval-decided', event: 'approval.decided', roles: [], toRequester: true, enabled: true }),
  Object.freeze({ id: 'rule-project-transition', event: 'project.transition', roles: ['admin'], enabled: false }),
  Object.freeze({ id: 'rule-template-applied', event: 'template.applied', roles: ['admin'], enabled: false }),
  Object.freeze({ id: 'rule-alert-critical', event: 'alert.critical', roles: ['manager', 'admin'], enabled: false }),
]);

export function validateRules(rules) {
  const errors = {};
  const ids = new Set();
  rules.forEach((r, i) => {
    if (!r.id || ids.has(r.id)) errors[`${i}.id`] = 'Identifiant de règle manquant ou en double.';
    ids.add(r.id);
    if (!EVENTS.some((e) => e.code === r.event)) errors[`${i}.event`] = 'Événement inconnu.';
    if (typeof r.enabled !== 'boolean') errors[`${i}.enabled`] = 'Activation oui/non attendue.';
    const roles = r.roles ?? [];
    if (!Array.isArray(roles) || roles.some((x) => !ROLES.includes(x))) errors[`${i}.roles`] = 'Rôle destinataire inconnu.';
    else if (!roles.length && !r.toRequester && !r.toApprovers) errors[`${i}.roles`] = 'Choisissez au moins un destinataire.';
  });
  return errors;
}

/** Destinataires d'un événement : rôles + personnes (demandeur), règles désactivées ignorées. */
export function recipientsFor(rules, event, { requesterId, approverRoles = [] } = {}) {
  const roles = new Set();
  const userIds = new Set();
  for (const rule of rules.filter((r) => r.enabled && r.event === event)) {
    (rule.roles ?? []).forEach((r) => roles.add(r));
    if (rule.toApprovers) approverRoles.forEach((r) => roles.add(r));
    if (rule.toRequester && requesterId) userIds.add(requesterId);
  }
  return { roles: [...roles], userIds: [...userIds] };
}

export const isVisibleTo = (notification, { role, userId }) =>
  notification.recipients.roles.includes(role) || (Boolean(userId) && notification.recipients.userIds.includes(userId));

export function createNotificationsService({ repo, auth, audit, now = Date.now }) {
  const me = () => ({ role: auth.state().profile, userId: auth.state().user?.id ?? null });

  async function rules() {
    const { notificationRules } = await repo.snapshot();
    return notificationRules.find((r) => r.id === RULES_ID)?.rules ?? DEFAULT_RULES.map((r) => ({ ...r }));
  }

  return {
    listRules: rules,

    async saveRules(next, { dryRun = false } = {}) {
      auth.assertCan('settings.global.update');
      const errors = validateRules(next);
      if (Object.keys(errors).length) throw new AppError('E_VALIDATION', Object.values(errors).join(' '), { details: { errors } });
      const before = await rules();
      const changed = next.filter((r) => JSON.stringify(r) !== JSON.stringify(before.find((b) => b.id === r.id))).length;
      if (dryRun)
        return { status: 'preview', preview: { changes: [{ path: 'règles', before: before.length, after: next.length }], warnings: [] } };
      await repo.transact((draft, { stamp, actor }) => {
        captureInto(draft, { label: 'Règles de notification', stamp, actor, now: now() });
        draft.notificationRules = [{ id: RULES_ID, rules: next.map((r) => ({ ...r, roles: [...(r.roles ?? [])] })) }];
      });
      await audit.record({
        action: 'settings.notification.update',
        actorId: auth.state().user?.id ?? null,
        objectType: 'settings',
        objectId: 'notifications',
        newValue: { rules: next.length, modified: changed, enabled: next.filter((r) => r.enabled).length },
      });
      return { status: 'applied' };
    },

    /** Produit une notification selon les règles ; ne lève jamais d'erreur (la notification est accessoire). */
    async emit(event, { projectId, message, requesterId, approverRoles } = {}) {
      try {
        const recipients = recipientsFor(await rules(), event, { requesterId, approverRoles });
        if (!recipients.roles.length && !recipients.userIds.length) return null;
        const item = {
          id: newId('ntf', { now: now() }),
          event,
          at: new Date(now()).toISOString(),
          projectId,
          message,
          recipients,
          readBy: [],
        };
        await repo.transact(
          (draft) => {
            draft.notifications.push(item);
            if (draft.notifications.length > MAX_NOTIFICATIONS)
              draft.notifications.splice(0, draft.notifications.length - MAX_NOTIFICATIONS);
          },
          { permission: 'projects.update' },
        );
        return item;
      } catch {
        return null;
      }
    },

    /** Notifications destinées au profil / à la personne connectée (plus récentes d'abord). */
    async listForCurrentUser() {
      const who = me();
      const { notifications } = await repo.snapshot();
      return notifications
        .filter((n) => isVisibleTo(n, who))
        .map((n) => ({ ...n, read: Boolean(who.userId) && n.readBy.includes(who.userId) }))
        .sort((a, b) => (a.at < b.at ? 1 : -1));
    },

    async markRead(id) {
      const { userId } = me();
      if (!userId) return;
      await repo.transact(
        (draft) => {
          const n = draft.notifications.find((x) => x.id === id);
          if (n && !n.readBy.includes(userId)) n.readBy.push(userId);
        },
        { permission: 'projects.update' },
      );
    },
  };
}
