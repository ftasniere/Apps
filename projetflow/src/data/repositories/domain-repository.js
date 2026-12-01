/**
 * Dépôt « composite » d'un fichier de domaine : lecture d'un instantané et transactions multi-collections
 * exécutées sur la version la plus récente du fichier, en UNE écriture (cf. task-repository).
 * Utilisé par la gouvernance : une décision de changement crée la décision liée dans la même écriture.
 */
export function createDomainRepository({
  engine,
  domain,
  collections,
  assertCan,
  readPermission = 'projects.read',
  writePermission,
  actorId,
  now,
}) {
  return {
    async snapshot() {
      assertCan(readPermission);
      const { envelope } = await engine.read(domain);
      return Object.fromEntries(collections.map((c) => [c, envelope[c] ?? []]));
    },
    /**
     * @param {(draft: object, tools: { stamp: string, actor: string|null }) => unknown} mutator peut lever une erreur pour refuser l'écriture
     * @param {{ permission?: string }} [options] droit exigé (par défaut celui du dépôt)
     */
    async transact(mutator, { permission = writePermission } = {}) {
      assertCan(permission);
      let result;
      const outcome = await engine.update(domain, (draft) => {
        for (const c of collections) draft[c] ??= [];
        result = mutator(draft, { stamp: new Date(now()).toISOString(), actor: actorId() });
      });
      return { status: outcome.status, result };
    },
  };
}
