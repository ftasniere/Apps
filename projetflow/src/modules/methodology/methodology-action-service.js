/**
 * Créations depuis une fiche : tâche, risque, décision. Chaque création passe par le SERVICE de l'objet cible (droits, validation,
 * journal propres à ce module) puis enregistre l'utilisation dans la fiche (compteur + lien). La fiche n'est jamais modifiée
 * par la création elle-même : seul le compteur d'utilisation l'est.
 */
import { invalid } from './methodology-context.js';

export function createMethodologyActionService(ctx, { service, usage, planning = null, governance = null }) {
  const { auth } = ctx;
  async function source(cardId) {
    auth.assertCan('methodology.use');
    const card = await service.load(cardId);
    if (!['published', 'obsolete', 'validated'].includes(card.status) && ctx.me().role === 'user')
      throw invalid({ card: 'Fiche non disponible.' });
    return card;
  }
  const need = (service_, what) => {
    if (!service_) throw invalid({ module: `${what} : module indisponible.` });
  };

  return {
    /** Tâche issue d'une fiche (ou d'une de ses étapes) : nom, description et étiquette = code de la fiche. */
    async createTask(cardId, projectId, { stepId = null, name, assigneeId, start, durationDays, priority } = {}) {
      need(planning, 'Création de tâche');
      const card = await source(cardId);
      const step = stepId ? (card.steps ?? []).find((s) => s.id === stepId) : null;
      if (stepId && !step) throw invalid({ stepId: 'Étape inconnue.' });
      const input = {
        name: String(name || (step ? `${card.title} — ${step.title}` : card.title)).slice(0, 200),
        description: (step?.description || card.shortDescription || '').slice(0, 2000),
        labels: [card.code].filter(Boolean),
        ...(assigneeId ? { assigneeId } : {}),
        ...(start ? { start } : {}),
        ...{ durationDays: durationDays || 1 },
        ...(priority ? { priority } : {}),
      };
      const { task } = await planning.service.createTask(projectId, input);
      await usage.record(cardId, 'task', { objectId: task.id, projectId, label: task.name });
      return task;
    },
    /** Risque issu d'une fiche : probabilité, impact et type fournis par l'appelant (échelles du projet). */
    async createRisk(cardId, projectId, { title, kind = 'risk', probability, impact, description, ownerId } = {}) {
      need(governance, 'Création de risque');
      const card = await source(cardId);
      const risk = await governance.risks.create(projectId, {
        kind,
        title: String(title || card.title).slice(0, 120),
        description: description ?? card.shortDescription ?? '',
        probability,
        impact,
        ...(ownerId ? { ownerId } : {}),
        category: card.category,
      });
      await usage.record(cardId, 'risk', { objectId: risk.id, projectId, label: risk.title });
      return risk;
    },
    /** Décision issue d'une fiche : options facultatives (libellés). */
    async createDecision(cardId, projectId, { subject, context, options = [], dueDate, ownerId } = {}) {
      need(governance, 'Création de décision');
      const card = await source(cardId);
      const decision = await governance.decisions.create(projectId, {
        subject: String(subject || card.title).slice(0, 200),
        context: context ?? card.shortDescription ?? '',
        options: options.map((label) => ({ label })),
        ...(dueDate ? { dueDate } : {}),
        ...(ownerId ? { ownerId } : {}),
      });
      await usage.record(cardId, 'decision', { objectId: decision.id, projectId, label: decision.subject });
      return decision;
    },
  };
}
