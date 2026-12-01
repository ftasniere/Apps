/**
 * Service « notifications de communication » : règles de déclenchement (par déclencheur : canaux, destinataires, fréquence,
 * activation) et historique. Seule la notification DANS L'APPLICATION est réelle ; e-mail et Teams sont PRÉPARÉS et ne partent
 * qu'après confirmation explicite ; le webhook n'est pas disponible (une adresse de webhook est un secret, jamais stockée).
 * Il n'y a pas de tâche planifiée : l'évaluation se fait à l'ouverture par un Gestionnaire ou un Administrateur, avec déduplication.
 */
import { newId } from '../../core/ids.js';
import { NOTIFICATION_CHANNELS, prepareDelivery } from './communication-model.js';
import { invalid, notFound, rule } from './communication-context.js';

export const TRIGGERS = Object.freeze(
  [
    { code: 'risk.critical', label: 'Risque critique', alertTypes: ['risk.critical'] },
    { code: 'task.late', label: 'Retard du projet ou des tâches', alertTypes: ['tasks.late', 'project.late'] },
    { code: 'budget.overrun', label: 'Dépassement de budget', alertTypes: ['project.budget'] },
    { code: 'decision.pending', label: 'Décision en attente', alertTypes: ['decision.pending', 'decision.deferred'] },
    { code: 'document.to_validate', label: 'Document à valider', alertTypes: [] },
    { code: 'action.late', label: 'Action en retard', alertTypes: ['action.overdue'] },
  ].map((t) => Object.freeze(t)),
);
export const DELIVERY_FREQUENCIES = Object.freeze([
  { code: 'immediate', label: 'Immédiate (une fois par événement)' },
  { code: 'daily', label: 'Quotidienne (au plus une par jour)' },
  { code: 'weekly', label: 'Hebdomadaire (au plus une par semaine)' },
]);
export const NOTIFICATION_STATUSES = Object.freeze([
  { code: 'unread', label: 'Nouvelle' },
  { code: 'to_send', label: 'À envoyer (confirmation requise)' },
  { code: 'sent', label: 'Envoi enregistré' },
  { code: 'dismissed', label: 'Écartée' },
]);
const ROLES = ['user', 'manager', 'admin'];
const MAX_LOG = 500;

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  channels: Object.freeze(['in_app']),
  recipientRoles: Object.freeze(['manager', 'admin']),
  recipientIds: Object.freeze([]),
  frequency: 'daily',
});
const weekOf = (isoDate) => Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / (7 * 86_400_000));
const windowKey = (frequency, today) => (frequency === 'daily' ? today : frequency === 'weekly' ? `w${weekOf(today)}` : '');

export function createNotificationService(ctx, { repo, governance, documents, meetings }) {
  const { auth, me } = ctx;
  const resourceIds = async () => new Set((await ctx.resources()).map((r) => r.id));

  async function configs() {
    const { notificationConfigs } = await repo.snapshot();
    return TRIGGERS.map((t) => {
      const stored = notificationConfigs.find((c) => c.trigger === t.code && !c.projectId);
      return {
        id: t.code,
        trigger: t.code,
        label: t.label,
        ...DEFAULT_CONFIG,
        channels: [...DEFAULT_CONFIG.channels],
        recipientRoles: [...DEFAULT_CONFIG.recipientRoles],
        recipientIds: [],
        ...(stored ?? {}),
      };
    });
  }
  const recipientsOf = (config) => [...config.recipientRoles.map((r) => `role:${r}`), ...config.recipientIds.map((id) => `res:${id}`)];
  const messageOf = (c) => ({ title: c.title, message: c.message });

  /** Événements à notifier (calculés, jamais stockés tels quels) : alertes de gouvernance, documents à valider, actions de réunion. */
  async function candidates() {
    const out = [];
    const { open } = await governance.alerts.list();
    for (const t of TRIGGERS)
      for (const a of open.filter((x) => t.alertTypes.includes(x.type)))
        out.push({
          trigger: t.code,
          projectId: a.projectId,
          key: a.key,
          fingerprint: a.fingerprint,
          title: t.label,
          message: a.message,
          linkedEntities: [],
        });
    if (documents) {
      const { items } = await documents.service.list({ filters: { statuses: ['to_validate'] } }, { page: 1, size: 1000 });
      for (const d of items)
        out.push({
          trigger: 'document.to_validate',
          projectId: d.projectId,
          key: `doc:${d.id}`,
          fingerprint: d.version,
          title: 'Document à valider',
          message: `Document à valider : « ${d.title} » (version ${d.version}).`,
          linkedEntities: [{ type: 'document', id: d.id }],
        });
    }
    for (const a of await meetings.overdueActions())
      out.push({
        trigger: 'action.late',
        projectId: a.projectId,
        key: `mact:${a.id}`,
        fingerprint: a.dueDate,
        title: 'Action en retard',
        message: `Action de réunion « ${a.title} » en retard (échéance ${a.dueDate}).`,
        linkedEntities: [{ type: 'meeting', id: a.meetingId }],
      });
    return out;
  }

  return {
    TRIGGERS,
    configs,
    async saveConfig(trigger, patch) {
      auth.assertCan('communication.notifications');
      if (!TRIGGERS.some((t) => t.code === trigger)) throw notFound('Déclencheur');
      const errors = {};
      if (patch.enabled !== undefined && typeof patch.enabled !== 'boolean') errors.enabled = 'Activation oui / non attendue.';
      if (patch.channels !== undefined) {
        if (!Array.isArray(patch.channels) || patch.channels.some((c) => !NOTIFICATION_CHANNELS.some((n) => n.code === c)))
          errors.channels = 'Canal inconnu.';
        else if (patch.channels.includes('webhook'))
          errors.channels = 'Le canal webhook n’est pas disponible : une adresse de webhook est un secret.';
        else if (!patch.channels.length) errors.channels = 'Choisissez au moins un canal.';
      }
      if (
        patch.recipientRoles !== undefined &&
        (!Array.isArray(patch.recipientRoles) || patch.recipientRoles.some((r) => !ROLES.includes(r)))
      )
        errors.recipientRoles = 'Rôle destinataire inconnu.';
      if (patch.recipientIds !== undefined) {
        const known = await resourceIds();
        if (!Array.isArray(patch.recipientIds) || patch.recipientIds.some((id) => !known.has(id)))
          errors.recipientIds = 'Destinataire introuvable.';
      }
      if (patch.frequency !== undefined && !DELIVERY_FREQUENCIES.some((f) => f.code === patch.frequency))
        errors.frequency = 'Fréquence inconnue.';
      if (Object.keys(errors).length) throw invalid(errors, 'Règle de notification invalide : ');
      const next = { ...(await configs()).find((c) => c.trigger === trigger), ...patch };
      if (!next.recipientRoles.length && !next.recipientIds.length)
        throw invalid({ recipientRoles: 'Choisissez au moins un destinataire.' }, 'Règle de notification invalide : ');
      let saved;
      await repo.transact(
        (draft, { stamp, actor }) => {
          const record = Object.fromEntries(Object.entries(next).filter(([k]) => k !== 'label'));
          saved = { ...record, id: trigger, updatedAt: stamp, updatedBy: actor };
          draft.notificationConfigs = [...draft.notificationConfigs.filter((c) => !(c.trigger === trigger && !c.projectId)), saved];
        },
        { permission: 'communication.notifications' },
      );
      await ctx.audit.record({
        action: 'commnotif.rule',
        actorId: me().id,
        objectType: 'notification-rule',
        objectId: trigger,
        newValue: { enabled: saved.enabled, channels: saved.channels, frequency: saved.frequency },
      });
      return { ...saved, label: next.label };
    },

    /**
     * Évalue les règles et enregistre les nouvelles notifications (déduplication par empreinte et par fenêtre de fréquence).
     * Réservé à un Gestionnaire ou un Administrateur : c'est lui qui « déclenche » ; les autres profils consultent.
     */
    async evaluate() {
      auth.assertCan('communication.update');
      const [rules, found, { notificationLog }] = await Promise.all([configs(), candidates(), repo.snapshot()]);
      const today = ctx.today();
      const seen = new Set(notificationLog.map((n) => n.fingerprint));
      const fresh = [];
      let skipped = 0;
      for (const c of found) {
        const rule_ = rules.find((r) => r.trigger === c.trigger);
        if (!rule_?.enabled) {
          skipped += 1;
          continue;
        }
        for (const channel of rule_.channels) {
          const fingerprint = `${c.trigger}|${c.key}|${c.fingerprint}|${channel}|${windowKey(rule_.frequency, today)}`;
          if (seen.has(fingerprint)) continue;
          seen.add(fingerprint);
          fresh.push({ ...c, channel, fingerprint, recipients: recipientsOf(rule_) });
        }
      }
      if (!fresh.length) return { created: 0, skipped };
      let created = 0;
      await repo.transact(
        (draft, { stamp, actor }) => {
          for (const f of fresh) {
            const internal = f.channel === 'in_app';
            draft.notificationLog.push({
              id: newId('ntf', { now: ctx.now() }),
              type: 'alert',
              projectId: f.projectId,
              ...messageOf(f),
              recipients: f.recipients,
              channel: f.channel,
              trigger: f.trigger,
              fingerprint: f.fingerprint,
              scheduledAt: stamp,
              sentAt: internal ? stamp : null,
              status: internal ? 'unread' : 'to_send',
              linkedEntities: f.linkedEntities,
              audit: [{ at: stamp, actorId: actor, action: 'commnotif.fire' }],
              createdAt: stamp,
            });
            created += 1;
          }
          draft.notificationLog = draft.notificationLog.slice(-MAX_LOG);
        },
        { permission: 'communication.update' },
      );
      await ctx.audit.record({
        action: 'commnotif.fire',
        actorId: me().id,
        objectType: 'notification',
        objectId: 'batch',
        newValue: { created, skipped },
      });
      return { created, skipped };
    },

    /** Notifications visibles : celles adressées au rôle ou à la personne connectée ; un Gestionnaire ou Administrateur voit tout l'historique. */
    async list({ trigger, status, projectId, scope = 'mine' } = {}) {
      const [{ notificationLog }, mine, projects] = await Promise.all([repo.snapshot(), ctx.myResource(), ctx.visibleProjects()]);
      const who = me();
      const all = scope === 'all' && who.role !== 'user';
      return notificationLog
        .filter((n) => !n.projectId || projects.has(n.projectId))
        .filter((n) => all || n.recipients.includes(`role:${who.role}`) || (mine && n.recipients.includes(`res:${mine.id}`)))
        .filter((n) => (!trigger || n.trigger === trigger) && (!status || n.status === status) && (!projectId || n.projectId === projectId))
        .map((n) => ctx.clone(n))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    /** Écarte une notification (état partagé). La lecture est locale au poste (voir les préférences de l'interface). */
    async dismiss(id) {
      auth.assertCan('communication.update');
      const { after } = await ctx.mutate(repo, 'notificationLog', id, (n) => ({ ...n, status: 'dismissed' }), {
        permission: 'communication.update',
        action: 'commnotif.dismiss',
      });
      await ctx.audit.record({
        action: 'commnotif.dismiss',
        actorId: me().id,
        objectType: 'notification',
        objectId: id,
        projectId: after.projectId ?? undefined,
      });
      return after;
    },

    /** E-mail ou Teams : ne « part » qu'après confirmation explicite ; l'application prépare le lien ou le texte, rien n'est envoyé. */
    async confirmSend(id, { confirm } = {}) {
      auth.assertCan('communication.send');
      if (confirm !== true) throw rule('L’envoi doit être confirmé explicitement.', 'confirm');
      const { notificationLog } = await repo.snapshot();
      const current = notificationLog.find((n) => n.id === id);
      if (!current) throw notFound('Notification');
      if (current.status !== 'to_send') throw rule('Cette notification n’attend pas d’envoi.');
      const delivery = prepareDelivery({ channel: current.channel, title: current.title, content: current.message }, []);
      const { after } = await ctx.mutate(repo, 'notificationLog', id, (n, { stamp }) => ({ ...n, status: 'sent', sentAt: stamp }), {
        permission: 'communication.update',
        action: 'commnotif.fire',
      });
      await ctx.audit.record({
        action: 'commnotif.fire',
        actorId: me().id,
        objectType: 'notification',
        objectId: id,
        newValue: { channel: current.channel, simulated: true },
      });
      return { notification: after, delivery };
    },
  };
}
