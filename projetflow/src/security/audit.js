/**
 * Journal d'audit de sécurité. Les entrées passent par un « sink » (port) :
 * - mémoire (tests) ;
 * - file locale IndexedDB bornée (provisoire, avant envoi vers audit.json via file-store.js).
 * Aucun secret n'est jamais journalisé (clés sensibles retirées récursivement).
 */
import { AppError } from '../core/errors.js';
import { newId } from '../core/ids.js';

export const AUDIT_ACTIONS = Object.freeze([
  'login.success',
  'login.failure',
  'login.locked',
  'logout',
  'session.expired',
  'session.config.update',
  'account.create',
  'account.disable',
  'account.enable',
  'role.change',
  'password.reset',
  'password.change',
  // OneDrive : noms de fichiers uniquement, jamais de contenu ni de secret.
  'onedrive.consent',
  'onedrive.connect',
  'onedrive.disconnect',
  'onedrive.folder.select',
  'onedrive.init',
  'onedrive.write',
  'onedrive.error',
  'onedrive.conflict.detected',
  'onedrive.conflict.resolved',
  'onedrive.queue.replay',
  // Projets, personnes et champs personnalisés (transmis aussi à audit.json).
  'project.create',
  'project.update',
  'project.duplicate',
  'project.archive',
  'project.delete',
  'project.export',
  'resource.create',
  'resource.link-account',
  'customfield.create',
  'customfield.update',
  // Planning
  'task.create',
  'task.update',
  'task.delete',
  'task.duplicate',
  'milestone.create',
  'milestone.update',
  'milestone.delete',
  'baseline.create',
  'schedule.recompute',
  'workflow.update',
  'holiday.create',
  'holiday.delete',
  // Gouvernance (transmises aussi à audit.json)
  'risk.create',
  'risk.update',
  'risk.close',
  'risk.reopen',
  'risk.delete',
  'riskaction.create',
  'riskaction.update',
  'decision.create',
  'decision.update',
  'decision.decide',
  'decision.version',
  'decision.delete',
  'change.create',
  'change.update',
  'change.submit',
  'change.evaluate',
  'change.decide',
  'change.cancel',
  'meeting.create',
  'meeting.update',
  'meeting.close',
  'meeting.delete',
  'governance.settings.update',
  'alert.acknowledge',
  'notification.important',
  // Paramétrage (transmises aussi à audit.json)
  'config.org.ignored',
  'document.create',
  'document.update',
  'document.version',
  'document.restore',
  'document.lock',
  'document.unlock',
  'document.review.request',
  'document.review.respond',
  'document.validate',
  'document.publish',
  'document.obsolete',
  'document.archive',
  'document.unarchive',
  'document.delete',
  'document.undelete',
  'document.confidentiality',
  'document.assign',
  'document.status',
  'document.comment',
  'document.link',
  'document.unlink',
  'document.export',
  'document.consult',
  'document.distribute',
  'document.generate',
  'document.settings.update',
  'document.template.create',
  'document.template.update',
  'document.template.duplicate',
  'document.template.delete',
  'document.template.seed',
  'communication.create',
  'communication.update',
  'communication.submit',
  'communication.validate',
  'communication.reject',
  'communication.schedule',
  'communication.unschedule',
  'communication.send',
  'communication.archive',
  'communication.link',
  'communication.export',
  'communication.settings.update',
  'communication.template.create',
  'communication.template.update',
  'communication.template.delete',
  'communication.template.seed',
  'communication.meeting.create',
  'communication.meeting.update',
  'communication.meeting.minutes',
  'communication.meeting.action',
  'communication.meeting.cancel',
  'stakeholder.create',
  'stakeholder.update',
  'stakeholder.delete',
  'stakeholder.restore',
  'stakeholder.interaction',
  'commplan.save',
  'commplan.item',
  'commnotif.rule',
  'commnotif.fire',
  'commnotif.dismiss',
  'weather.create',
  'weather.update',
  'weather.override',
  'weather.validate',
  'weather.settings.update',
  'weather.generate',
  'weather.generate.failed',
  'presentation.template.create',
  'presentation.template.update',
  'presentation.template.duplicate',
  'presentation.template.delete',
  'presentation.template.seed',
  'methodology.create',
  'methodology.update',
  'methodology.duplicate',
  'methodology.lock',
  'methodology.unlock',
  'methodology.review.request',
  'methodology.review.respond',
  'methodology.validate',
  'methodology.publish',
  'methodology.unpublish',
  'methodology.obsolete',
  'methodology.archive',
  'methodology.unarchive',
  'methodology.delete',
  'methodology.undelete',
  'methodology.version',
  'methodology.restore',
  'methodology.comment',
  'methodology.link',
  'methodology.use',
  'methodology.export',
  'methodology.import',
  'methodology.bulk',
  'methodology.settings.update',
  'methodology.taxonomy.update',
  'methodology.rules.update',
  'methodology.template.create',
  'methodology.template.update',
  'methodology.template.delete',
  'settings.org.update',
  'settings.module.toggle',
  'settings.threshold.update',
  'settings.version.restore',
  'settings.export',
  'settings.import',
  'settings.reset',
  'settings.valuelist.create',
  'settings.valuelist.update',
  'settings.valuelist.archive',
  'settings.lifecycle.save',
  'settings.lifecycle.activate',
  'settings.workflow.update',
  'settings.template.create',
  'settings.template.update',
  'settings.template.archive',
  'settings.template.apply',
  'settings.notification.update',
  'customfield.archive',
  'project.transition',
  'approval.request',
  'approval.decide',
  // Portefeuille et rapports (transmises aussi à audit.json)
  'portfolio.create',
  'portfolio.update',
  'portfolio.archive',
  'portfolio.link',
  'portfolio.unlink',
  'portfolio.score',
  'program.create',
  'program.update',
  'program.remove',
  'initiative.create',
  'initiative.update',
  'initiative.remove',
  'direction.create',
  'direction.update',
  'direction.archive',
  'objective.create',
  'objective.update',
  'objective.archive',
  'scoring.update',
  'view.save',
  'view.delete',
  'snapshot.create',
  'report.generate',
  'report.export',
]);

const SENSITIVE_KEY = /password|passwd|hash|salt|token|secret/i;

function scrub(value) {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !SENSITIVE_KEY.test(k))
        .map(([k, v]) => [k, scrub(v)]),
    );
  }
  return value;
}

export function createAuditLog({ sink, now = Date.now }) {
  return {
    async record({ action, actorId = null, objectType, objectId, oldValue, newValue, reason, projectId }) {
      if (!AUDIT_ACTIONS.includes(action)) throw new AppError('E_AUDIT', `Action d’audit inconnue : ${action}`);
      const entry = {
        id: newId('aud', { now: now() }),
        at: new Date(now()).toISOString(),
        actorId,
        action,
        objectType,
        objectId,
        ...(projectId === undefined ? {} : { projectId }),
        ...(oldValue === undefined ? {} : { oldValue: scrub(oldValue) }),
        ...(newValue === undefined ? {} : { newValue: scrub(newValue) }),
        ...(reason === undefined ? {} : { reason }),
      };
      await sink.append(entry);
      return entry;
    },
    listAsync: () => sink.listAsync(),
  };
}

export function createMemoryAuditSink() {
  const entries = [];
  return {
    async append(entry) {
      entries.push(entry);
    },
    list: () => [...entries],
    listAsync: async () => [...entries],
  };
}

/** File locale IndexedDB, bornée (les plus anciennes entrées sont éliminées). */
export function createOutboxAuditSink(store, { max = 500 } = {}) {
  return {
    async append(entry) {
      await store.set(entry.id, entry);
      const keys = (await store.keys()).sort();
      for (const key of keys.slice(0, Math.max(0, keys.length - max))) await store.delete(key);
    },
    listAsync: () => store.values(),
  };
}

/**
 * Journal local + transmission d'une partie des entrées vers un second puits (audit.json sur OneDrive).
 * La transmission est « au mieux » : une erreur ne bloque jamais l'action auditée (l'entrée reste dans la file locale).
 */
export function createForwardingAuditSink({ local, remote, shouldForward }) {
  return {
    async append(entry) {
      await local.append(entry);
      if (!shouldForward(entry)) return;
      try {
        await remote.append(entry);
      } catch {
        /* OneDrive indisponible : l'entrée locale subsiste */
      }
    },
    listAsync: () => local.listAsync(),
  };
}
