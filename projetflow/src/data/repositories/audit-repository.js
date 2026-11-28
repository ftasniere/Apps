/**
 * Journal d'audit partagé (audit.json › entries), en ajout seul : une entrée n'est jamais modifiée ni supprimée,
 * donc deux postes qui ajoutent en même temps ne se contredisent jamais (identifiants uniques → fusion sans conflit).
 */
export function createAuditRepository({ engine, assertCan }) {
  return {
    /** Puits d'audit (utilisé par security/audit.js). Les droits sont ceux de l'action déjà vérifiée. */
    sink: {
      append: (entry) =>
        engine.update('audit', (draft) => {
          if (!draft.entries.some((e) => e.id === entry.id)) draft.entries.push(entry);
        }),
    },
    /** Journal d'un projet (filtré sur `projectId`, plus récent d'abord) ; `prefixes` limite aux familles d'actions. */
    async listForProject(projectId, { prefixes } = {}) {
      assertCan('audit.read');
      const { envelope } = await engine.read('audit');
      return envelope.entries
        .filter((e) => e.projectId === projectId && (!prefixes || prefixes.some((p) => e.action.startsWith(p))))
        .sort((a, b) => (a.at < b.at ? 1 : -1));
    },
    async listFor(objectType, objectId) {
      assertCan('audit.read');
      const { envelope } = await engine.read('audit');
      return envelope.entries.filter((e) => e.objectType === objectType && e.objectId === objectId).sort((a, b) => (a.at < b.at ? 1 : -1));
    },
  };
}
