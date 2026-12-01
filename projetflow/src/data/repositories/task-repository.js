/**
 * Dépôt du planning (tasks.json : tâches, jalons, baselines). Les modifications du planning sont COMPOSITES
 * (une tâche + le décalage de ses successeurs + les phases) : elles passent donc par une transaction unique,
 * exécutée sur la version la plus récente du fichier et écrite en une seule opération.
 */
export function createTaskRepository({ engine, assertCan, actorId, now }) {
  return {
    /** Lecture (droit de consultation) : les tâches de TOUS les projets, filtrées par le service. */
    async snapshot() {
      assertCan('projects.read');
      const { envelope } = await engine.read('tasks');
      return { tasks: envelope.tasks ?? [], milestones: envelope.milestones ?? [], baselines: envelope.baselines ?? [] };
    },

    /**
     * @param {(draft: { tasks: object[], milestones: object[], baselines: object[] }, tools: { stamp: string, actor: string|null }) => unknown} mutator
     *   le mutateur modifie le brouillon et peut lever une erreur pour refuser l'écriture
     * @returns {Promise<{ status: string, result: unknown }>}
     */
    async transact(mutator) {
      assertCan('tasks.manage');
      let result;
      const outcome = await engine.update('tasks', (draft) => {
        draft.tasks ??= [];
        draft.milestones ??= [];
        draft.baselines ??= [];
        result = mutator(draft, { stamp: new Date(now()).toISOString(), actor: actorId() });
      });
      return { status: outcome.status, result };
    },
  };
}
