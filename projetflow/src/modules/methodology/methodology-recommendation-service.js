/**
 * Recommandations contextuelles : pour un contexte (projet, phase, risque, décision, jalon, clôture, document manquant), les règles
 * ACTIVES (valeurs par défaut en code, modifiables par l'Administrateur) désignent les fiches publiées à proposer. Chaque
 * recommandation porte ses RAISONS (jamais de suggestion opaque). Lecture seule : aucune écriture, aucune donnée de projet modifiée.
 */
import { normalizeText } from '../../core/text.js';
import { PUBLIC_STATUSES, labelOf } from './methodology-model.js';
import { invalid } from './methodology-context.js';

const norm = (v) => normalizeText(String(v ?? ''));

/** Fiche × règle → raisons (vide si la fiche ne correspond pas à la règle). */
export function matchRule(card, rule, { phases = [], lists = {} } = {}) {
  const reasons = [];
  const wanted = [...new Set([...(rule.phases ?? []), ...phases])];
  const cardPhases = [card.phase, ...(card.relatedPhases ?? [])];
  const has = (list, code) => list?.find?.((i) => i.code === code)?.label ?? code;
  const phase = wanted.find((p) => cardPhases.includes(p));
  if (phase) reasons.push(`Phase « ${has(lists.phases, phase)} »`);
  if ((rule.categories ?? []).includes(card.category)) reasons.push(`Catégorie « ${has(lists.categories, card.category)} »`);
  if ((rule.types ?? []).includes(card.type)) reasons.push(`Type « ${has(lists.types, card.type)} »`);
  const tags = new Set((card.tags ?? []).map(norm));
  const tag = (rule.tags ?? []).find((t) => tags.has(norm(t)));
  if (tag) reasons.push(`Étiquette « ${tag} »`);
  const haystack = norm([card.title, ...(card.keywords ?? [])].join(' '));
  const keyword = (rule.keywords ?? []).find((k) => haystack.includes(norm(k)));
  if (keyword) reasons.push(`Mot-clé « ${keyword} »`);
  return reasons;
}

export function createMethodologyRecommendationService(ctx, { repo, taxonomy, governance = null, documents = null }) {
  const { auth } = ctx;
  const soft = async (task, fallback) => {
    try {
      return await task();
    } catch {
      return fallback;
    }
  };

  /** Fiches visibles ET publiées (ou obsolètes pour l'historique), dernières versions seulement. */
  async function candidates() {
    const { cards } = await repo.snapshot();
    return cards.filter((c) => c.status === 'published' && c.isLatest !== false && !c.deletedAt && PUBLIC_STATUSES.includes(c.status));
  }

  /** Cœur : applique les règles du contexte et agrège scores et raisons par fiche. */
  async function apply(context, { phases = [], extraKeywords = [], usedIn = null, limit = 8, ruleIds = null } = {}) {
    const [tax, rules, pool] = await Promise.all([taxonomy.get(), taxonomy.rules(), candidates()]);
    const active = rules.filter((r) => r.enabled && r.context === context && (!ruleIds || ruleIds.includes(r.id)));
    const merged = new Map();
    for (const rule of active) {
      const rulePhases = rule.phases?.length ? [] : phases;
      const extended = extraKeywords.length ? { ...rule, keywords: [...(rule.keywords ?? []), ...extraKeywords] } : rule;
      for (const card of pool) {
        const reasons = matchRule(card, extended, { phases: rulePhases, lists: tax.lists });
        if (!reasons.length) continue;
        const entry = merged.get(card.id) ?? { card, score: 0, reasons: [] };
        entry.score += rule.boost + reasons.length;
        entry.reasons.push(...reasons.map((r) => `${r} — règle « ${rule.name} »`));
        merged.set(card.id, entry);
      }
    }
    const items = [...merged.values()]
      .map((e) => ({
        id: e.card.id,
        code: e.card.code,
        title: e.card.title,
        shortDescription: e.card.shortDescription,
        category: e.card.category,
        categoryLabel: labelOf(tax.lists.categories, e.card.category),
        phase: e.card.phase,
        score: e.score,
        reasons: [...new Set(e.reasons)],
        alreadyUsed: Boolean(usedIn && (e.card.linkedObjects ?? []).some((o) => o.projectId === usedIn)),
      }))
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'fr'));
    return { context, rules: active.map((r) => ({ id: r.id, name: r.name })), items: items.slice(0, limit), total: items.length };
  }

  return {
    /** Fiche projet : phase du projet (correspondance éditable), priorité/santé, risques ouverts, décisions en attente, documents manquants. */
    async forProject(projectId, { limit = 8 } = {}) {
      auth.assertCan('methodology.read');
      const [project, tax] = await Promise.all([ctx.project(projectId), taxonomy.get()]);
      const phases = tax.phaseMapping[project.phase] ?? [];
      const sections = [await apply('project', { phases, usedIn: projectId, limit: limit * 2 })];
      const risky = project.priority === 'critical' || project.priority === 'high' || ['amber', 'red'].includes(project.health);
      sections[0].items = sections[0].items.filter((i) => risky || !i.reasons.every((r) => /règle « Projet prioritaire/.test(r)));
      const [risks, decisions, existing] = await Promise.all([
        governance ? soft(() => governance.risks.list(projectId, { includeClosed: false }), []) : [],
        governance ? soft(() => governance.decisions.list(projectId), []) : [],
        documents
          ? soft(() => documents.service.list({ filters: { projectIds: [projectId] } }, { page: 1, size: 500 }).then((r) => r.items), [])
          : [],
      ]);
      const missingTypes = (tax.expectedDocuments[project.phase] ?? []).filter((t) => !existing.some((d) => d.type === t));
      const extras = [];
      if (risks.some((r) => r.status !== 'closed')) extras.push(await apply('risk', { usedIn: projectId, limit }));
      if (decisions.some((d) => d.status === 'pending')) extras.push(await apply('decision', { usedIn: projectId, limit }));
      if (project.phase === 'closing') extras.push(await apply('closure', { usedIn: projectId, limit }));
      if (missingTypes.length) extras.push(await apply('missing-document', { usedIn: projectId, limit, extraKeywords: missingTypes }));
      const seen = new Set();
      const items = [...sections, ...extras]
        .flatMap((s) => s.items.map((i) => ({ ...i, context: s.context })))
        .filter((i) => !seen.has(i.id) && seen.add(i.id))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
      return { projectId, phase: project.phase, missingDocuments: missingTypes, items };
    },
    /** Autres contextes ponctuels (un risque, une décision, un jalon, la clôture, une phase). */
    async forContext(context, params = {}) {
      auth.assertCan('methodology.read');
      if (!['phase', 'risk', 'decision', 'milestone', 'closure', 'missing-document', 'project'].includes(context))
        throw invalid({ context: 'Contexte de recommandation inconnu.' });
      const keywords = [params.title, ...(params.keywords ?? [])].filter(Boolean);
      return apply(context, {
        phases: params.phases ?? [],
        extraKeywords: context === 'risk' || context === 'decision' ? keywords : [],
        limit: params.limit ?? 8,
      });
    },
  };
}
