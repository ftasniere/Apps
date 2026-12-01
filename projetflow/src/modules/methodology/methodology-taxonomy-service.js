/**
 * Service « taxonomie » : listes de référence (phases, catégories, types, maturité, rôles, normes, outils, livrables, tags),
 * correspondance des phases de projet, documents attendus par phase et règles de recommandation. Valeurs par DÉFAUT en code,
 * remplacées par celles de l'Administrateur ; un code utilisé par une fiche ne se supprime pas (on le désactive).
 */
import { AppError } from '../../core/errors.js';
import { DEFAULT_EXPECTED_DOCUMENTS, DEFAULT_PHASE_MAPPING, DEFAULT_TAXONOMY, TAXONOMY_LISTS } from './methodology-model.js';
import { validateTaxonomyList } from './methodology-validator.js';
import { DEFAULT_RECOMMENDATION_RULES, validateRules } from './methodology-rules.js';
import { invalid } from './methodology-context.js';

const FIELD_OF = {
  phases: ['phase', 'relatedPhases'],
  categories: ['category'],
  types: ['type'],
  maturityLevels: ['maturityLevel'],
  roles: ['targetRoles'],
  standards: ['standards'],
  tools: ['tools'],
  deliverables: ['deliverables'],
  tags: [],
};

export function createMethodologyTaxonomyService(ctx, { repo, cardsRepo }) {
  const { auth, me } = ctx;
  const record = (taxonomy, id) => taxonomy.find((t) => t.id === id);

  async function resolved() {
    const { taxonomy } = await repo.snapshot();
    const lists = {};
    for (const name of TAXONOMY_LISTS)
      lists[name] = (record(taxonomy, name)?.items ?? DEFAULT_TAXONOMY[name]).map((i) => ({ active: true, ...i }));
    return {
      lists,
      phaseMapping: record(taxonomy, 'phaseMapping')?.map ?? structuredClone(DEFAULT_PHASE_MAPPING),
      expectedDocuments: record(taxonomy, 'expectedDocuments')?.map ?? structuredClone(DEFAULT_EXPECTED_DOCUMENTS),
    };
  }
  const usageOf = async (name, code) => {
    const { cards } = await cardsRepo.snapshot();
    const fields = FIELD_OF[name] ?? [];
    return cards.filter((c) => !c.deletedAt && fields.some((f) => (Array.isArray(c[f]) ? c[f].includes(code) : c[f] === code))).length;
  };

  async function write(id, patch, action, logValue) {
    await repo.transact(
      (draft, { stamp, actor }) => {
        const entry = { id, ...patch, updatedAt: stamp, updatedBy: actor };
        draft.taxonomy = [...draft.taxonomy.filter((t) => t.id !== id), entry];
      },
      { permission: 'methodology.taxonomy' },
    );
    await ctx.audit.record({ action, actorId: me().id, objectType: 'methodology-taxonomy', objectId: id, newValue: logValue });
  }

  return {
    get: async () => {
      auth.assertCan('methodology.read');
      return resolved();
    },
    /** Codes de TOUTES les entrées (actives ou non) : une fiche existante reste valide si une valeur est désactivée. */
    async codes() {
      const { lists } = await resolved();
      return Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.map((i) => ({ code: i.code }))]));
    },
    /** Remplace une liste. Supprimer un code utilisé par une fiche est refusé : le désactiver (`active: false`). */
    async saveList(name, items) {
      auth.assertCan('methodology.taxonomy');
      const errors = validateTaxonomyList(name, items);
      if (Object.keys(errors).length) throw invalid(errors, 'Taxonomie invalide : ');
      const before = (await resolved()).lists[name];
      for (const old of before) {
        if (items.some((i) => i.code === old.code)) continue;
        const used = await usageOf(name, old.code);
        if (used)
          throw new AppError(
            'E_VALIDATION',
            `Impossible de supprimer « ${old.label} » : utilisé par ${used} fiche(s). Désactivez-le plutôt.`,
            { details: { errors: { [old.code]: 'utilisé' } } },
          );
      }
      await write(
        name,
        { items: items.map((i) => ({ code: i.code, label: i.label.trim(), active: i.active !== false })) },
        'methodology.taxonomy.update',
        { list: name, count: items.length },
      );
      return (await resolved()).lists[name];
    },
    /** Correspondance phase de projet → phases méthodologiques ; documents attendus par phase de projet. */
    async saveMap(kind, map) {
      auth.assertCan('methodology.taxonomy');
      if (!['phaseMapping', 'expectedDocuments'].includes(kind)) throw invalid({ kind: 'Correspondance inconnue.' });
      const { lists } = await resolved();
      const errors = {};
      for (const [key, values] of Object.entries(map ?? {})) {
        if (!['start', 'initiation', 'execution', 'closing'].includes(key)) errors[key] = 'Phase de projet inconnue.';
        else if (!Array.isArray(values) || values.some((v) => typeof v !== 'string' || !v.trim())) errors[key] = 'Liste de codes attendue.';
        else if (kind === 'phaseMapping' && values.some((v) => !lists.phases.some((p) => p.code === v)))
          errors[key] = 'Une phase méthodologique est inconnue.';
      }
      if (Object.keys(errors).length) throw invalid(errors, 'Correspondance invalide : ');
      await write(kind, { map }, 'methodology.taxonomy.update', { kind });
      return (await resolved())[kind];
    },
    async rules() {
      auth.assertCan('methodology.read');
      const { recommendationRules } = await repo.snapshot();
      const stored = new Map(recommendationRules.map((r) => [r.id, r]));
      return DEFAULT_RECOMMENDATION_RULES.map((d) => ({ ...d, ...(stored.get(d.id) ?? {}) })).concat(
        recommendationRules.filter((r) => !DEFAULT_RECOMMENDATION_RULES.some((d) => d.id === r.id)),
      );
    },
    async saveRules(rules) {
      auth.assertCan('methodology.rules');
      const { lists } = await resolved();
      const errors = validateRules(rules, lists);
      if (Object.keys(errors).length) throw invalid(errors, 'Règles de recommandation invalides : ');
      await repo.transact(
        (draft, { stamp, actor }) => {
          draft.recommendationRules = rules.map((r) => ({ ...r, updatedAt: stamp, updatedBy: actor }));
        },
        { permission: 'methodology.rules' },
      );
      await ctx.audit.record({
        action: 'methodology.rules.update',
        actorId: me().id,
        objectType: 'methodology-rules',
        objectId: 'rules',
        newValue: { count: rules.length },
      });
      return this.rules();
    },
  };
}
