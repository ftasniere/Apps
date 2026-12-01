/**
 * Règles de recommandation : valeurs PAR DÉFAUT (modifiables par l'Administrateur) et validation. Une règle décrit, pour un
 * contexte, les fiches à proposer (phases, catégories, types, tags, mots-clés) et son poids (`boost`). Fonctions pures.
 */
export const CONTEXTS = Object.freeze([
  { code: 'project', label: 'Fiche projet : phase du projet' },
  { code: 'phase', label: 'Phase méthodologique' },
  { code: 'risk', label: 'Risque' },
  { code: 'decision', label: 'Décision' },
  { code: 'milestone', label: 'Jalon' },
  { code: 'closure', label: 'Clôture' },
  { code: 'missing-document', label: 'Document attendu manquant' },
]);
const rule = (id, name, context, criteria, boost) =>
  Object.freeze({ id, name, context, enabled: true, phases: [], categories: [], types: [], tags: [], keywords: [], boost, ...criteria });

export const DEFAULT_RECOMMENDATION_RULES = Object.freeze([
  rule('project-phase', 'Fiches de la phase du projet', 'project', {}, 10),
  rule(
    'project-priority',
    'Projet prioritaire ou en risque : gouvernance et risques',
    'project',
    { categories: ['governance', 'risks'] },
    4,
  ),
  rule('phase', 'Fiches de la phase', 'phase', {}, 10),
  rule('risk', 'Méthodes de gestion des risques', 'risk', { categories: ['risks'] }, 12),
  rule(
    'decision',
    'Méthodes d’arbitrage et de gouvernance',
    'decision',
    { categories: ['governance'], keywords: ['arbitrage', 'décision', 'decision'] },
    12,
  ),
  rule(
    'milestone',
    'Checklists de revue et de validation',
    'milestone',
    { types: ['checklist'], keywords: ['revue', 'validation', 'jalon'] },
    12,
  ),
  rule(
    'closure',
    'Bilan, bénéfices et retours d’expérience',
    'closure',
    {
      phases: ['closure', 'improvement'],
      types: ['lessons_learned', 'checklist'],
      keywords: ['bilan', 'bénéfices', 'retour d’expérience'],
    },
    12,
  ),
  rule('missing-document', 'Modèles du document manquant', 'missing-document', { types: ['document_template', 'template'] }, 8),
]);

/** @returns {Record<string, string>} erreurs par champ */
export function validateRules(rules, lists = {}) {
  const errors = {};
  if (!Array.isArray(rules)) return { rules: 'Liste attendue.' };
  if (rules.length > 100) errors.rules = 'Au plus 100 règles.';
  const ids = new Set();
  rules.forEach((r, i) => {
    if (!r.id || ids.has(r.id)) errors[`${i}.id`] = 'Identifiant de règle manquant ou en double.';
    ids.add(r.id);
    if (!CONTEXTS.some((c) => c.code === r.context)) errors[`${i}.context`] = 'Contexte inconnu.';
    if (!String(r.name ?? '').trim() || r.name.length > 120) errors[`${i}.name`] = 'Nom obligatoire (120 caractères au plus).';
    if (typeof r.enabled !== 'boolean') errors[`${i}.enabled`] = 'Activation oui / non attendue.';
    if (!Number.isInteger(r.boost) || r.boost < 1 || r.boost > 100) errors[`${i}.boost`] = 'Poids : entier de 1 à 100.';
    for (const [field, list] of [
      ['phases', 'phases'],
      ['categories', 'categories'],
      ['types', 'types'],
    ]) {
      const values = r[field] ?? [];
      if (!Array.isArray(values)) errors[`${i}.${field}`] = 'Liste attendue.';
      else if (lists[list] && values.some((v) => !lists[list].some((x) => x.code === v)))
        errors[`${i}.${field}`] = 'Valeur absente de la taxonomie.';
    }
    for (const field of ['tags', 'keywords']) {
      const values = r[field] ?? [];
      if (!Array.isArray(values) || values.some((v) => typeof v !== 'string' || !v.trim() || v.length > 60))
        errors[`${i}.${field}`] = 'Chaque élément : 1 à 60 caractères.';
    }
  });
  return errors;
}
