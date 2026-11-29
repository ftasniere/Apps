/** Validation des fiches méthode : messages en français, un par champ. Fonction pure. */
import { isSafeLink } from '../../core/safe-link.js';
import { isIsoDate } from '../governance/risk-model.js';
import { BLOCK_TYPES, LANGUAGES, LIMITS, STATUSES, TAXONOMY_LISTS } from './methodology-model.js';

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const inList = (items, code) => items.some((i) => i.code === code);

/**
 * @param {object} card
 * @param {{ taxonomy?: Record<string, {code: string}[]>, resourceIds?: Set<string>, cardIds?: Set<string>, templateIds?: Set<string> }} [ctx]
 *   références connues (absentes : non contrôlées). La taxonomie contient TOUS les codes, actifs ou non : une fiche existante
 *   reste valide même si une valeur a été désactivée depuis.
 */
export function validateCard(card, ctx = {}) {
  const errors = {};
  const tax = ctx.taxonomy;
  const known = (id) => !ctx.resourceIds || ctx.resourceIds.has(id);
  if (blank(card.title)) errors.title = 'Le titre de la fiche est obligatoire.';
  else if (card.title.length > LIMITS.title) errors.title = `Le titre ne doit pas dépasser ${LIMITS.title} caractères.`;
  if (!STATUSES.some((s) => s.code === card.status)) errors.status = 'Statut inconnu.';
  if (!blank(card.language) && !inList(LANGUAGES, card.language)) errors.language = 'Langue non disponible.';
  if (String(card.shortDescription ?? '').length > LIMITS.short)
    errors.shortDescription = `La description courte ne doit pas dépasser ${LIMITS.short} caractères.`;
  for (const [key, label] of [
    ['phase', 'La phase'],
    ['category', 'La catégorie'],
    ['type', 'Le type'],
  ]) {
    const list = tax?.[{ phase: 'phases', category: 'categories', type: 'types' }[key]];
    if (blank(card[key])) errors[key] = `${label} est obligatoire.`;
    else if (list && !inList(list, card[key])) errors[key] = `${label} n’existe pas dans la taxonomie.`;
  }
  if (!blank(card.maturityLevel) && tax?.maturityLevels && !inList(tax.maturityLevels, card.maturityLevel))
    errors.maturityLevel = 'Niveau de maturité inconnu.';

  // Listes de codes de la taxonomie.
  for (const [field, list] of [
    ['relatedPhases', 'phases'],
    ['targetRoles', 'roles'],
    ['deliverables', 'deliverables'],
    ['tools', 'tools'],
    ['standards', 'standards'],
  ]) {
    const values = card[field] ?? [];
    if (!Array.isArray(values)) errors[field] = 'Liste attendue.';
    else if (values.length > LIMITS.list) errors[field] = `Au plus ${LIMITS.list} éléments.`;
    else if (tax?.[list] && values.some((c) => !inList(tax[list], c))) errors[field] = 'Une valeur n’existe pas dans la taxonomie.';
    else if (new Set(values).size !== values.length) errors[field] = 'Une valeur figure deux fois.';
  }
  // Listes de textes courts.
  for (const field of ['objectives', 'whenToUse', 'inputs', 'outputs', 'rules', 'pitfalls', 'successCriteria']) {
    const values = card[field] ?? [];
    if (!Array.isArray(values)) errors[field] = 'Liste attendue.';
    else if (values.length > LIMITS.list) errors[field] = `Au plus ${LIMITS.list} éléments.`;
    else if (values.some((v) => typeof v !== 'string' || !v.trim() || v.length > LIMITS.item))
      errors[field] = `Chaque élément doit contenir de 1 à ${LIMITS.item} caractères.`;
  }
  for (const [field, max] of [
    ['keywords', LIMITS.keywords],
    ['tags', LIMITS.tags],
  ]) {
    const values = card[field] ?? [];
    if (!Array.isArray(values) || values.some((v) => typeof v !== 'string' || !v.trim() || v.length > 40))
      errors[field] = 'Chaque élément doit contenir de 1 à 40 caractères.';
    else if (values.length > max) errors[field] = `Au plus ${max} éléments.`;
  }
  // Étapes et rôles structurés.
  const steps = card.steps ?? [];
  if (!Array.isArray(steps) || steps.length > LIMITS.step) errors.steps = `Au plus ${LIMITS.step} étapes.`;
  else
    steps.forEach((s, i) => {
      if (blank(s.title)) errors[`steps.${i}.title`] = 'Le titre de l’étape est obligatoire.';
      else if (s.title.length > LIMITS.item) errors[`steps.${i}.title`] = `Titre d’étape : ${LIMITS.item} caractères au plus.`;
      if (String(s.description ?? '').length > LIMITS.blockText)
        errors[`steps.${i}.description`] = `Description d’étape : ${LIMITS.blockText} caractères au plus.`;
    });
  (card.roles ?? []).forEach((r, i) => {
    if (blank(r.role)) errors[`roles.${i}.role`] = 'Le rôle est obligatoire.';
    if (String(r.responsibility ?? '').length > LIMITS.item)
      errors[`roles.${i}.responsibility`] = `Responsabilité : ${LIMITS.item} caractères au plus.`;
  });
  // Contenu détaillé en blocs : jamais de HTML, seulement des blocs typés.
  const blocks = card.longDescription ?? [];
  if (!Array.isArray(blocks) || blocks.length > LIMITS.blocks) errors.longDescription = `Au plus ${LIMITS.blocks} blocs.`;
  else
    blocks.forEach((b, i) => {
      if (!BLOCK_TYPES.some((t) => t.code === b.type)) errors[`longDescription.${i}`] = 'Type de bloc inconnu.';
      else if (b.type === 'list') {
        if (!Array.isArray(b.items) || b.items.some((x) => typeof x !== 'string' || !x.trim() || x.length > LIMITS.item))
          errors[`longDescription.${i}`] = 'Liste invalide.';
      } else if (blank(b.text) || b.text.length > LIMITS.blockText)
        errors[`longDescription.${i}`] = `Texte de 1 à ${LIMITS.blockText} caractères attendu.`;
    });
  // Références aux normes et liens externes.
  (card.references ?? []).forEach((r, i) => {
    if (tax?.standards && !inList(tax.standards, r.standard)) errors[`references.${i}.standard`] = 'Norme ou référentiel inconnu.';
    if (blank(r.reference)) errors[`references.${i}.reference`] = 'La référence (section, chapitre…) est obligatoire.';
    if (!blank(r.url) && !isSafeLink(r.url))
      errors[`references.${i}.url`] = 'Lien invalide : seules les adresses http ou https sont acceptées.';
  });
  const links = card.linkedDocuments ?? [];
  if (links.length > LIMITS.links) errors.linkedDocuments = `Au plus ${LIMITS.links} liens.`;
  links.forEach((l, i) => {
    if (blank(l.title)) errors[`linkedDocuments.${i}.title`] = 'Le titre du lien est obligatoire.';
    if (!isSafeLink(l.url)) errors[`linkedDocuments.${i}.url`] = 'Lien invalide : seules les adresses http ou https sont acceptées.';
  });
  const templates = card.linkedTemplates ?? [];
  if (!Array.isArray(templates) || new Set(templates).size !== templates.length)
    errors.linkedTemplates = 'Liste de modèles invalide ou en double.';
  else if (ctx.templateIds && templates.some((id) => !ctx.templateIds.has(id)))
    errors.linkedTemplates = 'Un modèle associé est introuvable.';
  const related = card.relatedMethodCards ?? [];
  if (!Array.isArray(related) || related.includes(card.id) || new Set(related).size !== related.length)
    errors.relatedMethodCards = 'Fiches liées invalides (doublon ou fiche elle-même).';
  else if (ctx.cardIds && related.some((id) => !ctx.cardIds.has(id))) errors.relatedMethodCards = 'Une fiche liée est introuvable.';
  // Personnes.
  for (const field of ['authorId', 'reviewerId', 'validatorId'])
    if (!blank(card[field]) && !known(card[field])) errors[field] = 'Personne introuvable.';
  if ((card.contributors ?? []).some((id) => !known(id))) errors.contributors = 'Un contributeur est introuvable.';
  for (const field of ['reviewDueAt'])
    if (!blank(card[field]) && !isIsoDate(card[field])) errors[field] = 'Date invalide : format attendu AAAA-MM-JJ.';
  return { valid: Object.keys(errors).length === 0, errors };
}

/** Valide une liste de taxonomie : codes minuscules uniques, libellés, indicateur d'activité. */
export function validateTaxonomyList(name, items) {
  const errors = {};
  if (!TAXONOMY_LISTS.includes(name)) return { list: 'Liste de taxonomie inconnue.' };
  if (!Array.isArray(items)) return { items: 'Liste attendue.' };
  if (items.length > 200) errors.items = 'Au plus 200 éléments par liste.';
  if (['phases', 'categories', 'types'].includes(name) && items.filter((i) => i.active !== false).length < 1)
    errors.items = 'Au moins un élément actif est nécessaire.';
  const seen = new Set();
  items.forEach((it, i) => {
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(it?.code ?? ''))
      errors[`${i}.code`] = 'Code : lettres minuscules, chiffres et « _ » (2 à 40 caractères).';
    else if (seen.has(it.code)) errors[`${i}.code`] = 'Ce code est déjà utilisé.';
    seen.add(it?.code);
    if (blank(it?.label) || it.label.length > 80) errors[`${i}.label`] = 'Le libellé est obligatoire (80 caractères au plus).';
    if (it?.active !== undefined && typeof it.active !== 'boolean') errors[`${i}.active`] = 'Valeur oui / non attendue.';
  });
  return errors;
}
