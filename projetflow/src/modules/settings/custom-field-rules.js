/**
 * Champs personnalisés : définitions, valeurs, formules, affichage. Fonctions PURES.
 * Principe : un champ ne casse jamais les données existantes — un champ désactivé n'est plus exigé mais ses valeurs
 * restent lisibles, une option retirée d'une liste reste tolérée tant que la valeur n'est pas modifiée.
 */
import { evaluateCondition, validateCondition } from './conditions.js';
import { evaluateFormula, formulaCycles, parseFormula } from './formula.js';

const freeze = (items) => Object.freeze(items.map((i) => Object.freeze(i)));

export const ENTITIES = freeze([
  { code: 'project', label: 'Projets' },
  { code: 'task', label: 'Tâches' },
  { code: 'risk', label: 'Risques' },
  { code: 'resource', label: 'Ressources' },
  { code: 'decision', label: 'Décisions' },
  { code: 'document', label: 'Documents' },
  { code: 'communication', label: 'Communications' },
  { code: 'stakeholder', label: 'Parties prenantes' },
  { code: 'meeting', label: 'Réunions' },
  { code: 'weather', label: 'Météos' },
  { code: 'methodology', label: 'Fiches méthode' },
]);
export const FIELD_TYPES = freeze([
  { code: 'text', label: 'Texte' },
  { code: 'number', label: 'Nombre' },
  { code: 'date', label: 'Date' },
  { code: 'list', label: 'Liste déroulante' },
  { code: 'boolean', label: 'Oui / non' },
  { code: 'user', label: 'Utilisateur (personne)' },
  { code: 'link', label: 'Lien' },
  { code: 'formula', label: 'Formule (calculé)' },
]);

/** Champs standards utilisables dans les conditions, par entité. */
export const CORE_FIELDS = Object.freeze({
  project: ['status', 'priority', 'phase', 'health', 'visibility'],
  task: ['status', 'priority', 'kind'],
  risk: ['kind', 'status', 'strategy', 'criticality'],
  resource: ['title'],
  decision: ['status'],
});

const KEY = new RegExp('^[a-z][a-z0-9_]{1,31}$');
/** Noms qui masqueraient une propriété native de l'objet portant les valeurs (`custom.constructor`). */
const RESERVED_KEYS = new Set(['constructor', 'prototype']);
const ISO = new RegExp('^\\d{4}-\\d{2}-\\d{2}$');
export const MAX_TEXT = 500;
const BOOLEAN_RULES = ['required', 'showInList', 'filterable', 'exportable'];

const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const isDate = (v) => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const isLink = (v) => {
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol) && v.length <= MAX_TEXT;
  } catch {
    return false;
  }
};

/** Options d'un champ liste : [{ code, label }] (options en ligne, ou liste de valeurs partagée). */
export function optionsOf(def, valueLists = []) {
  if (def.listId)
    return (valueLists.find((l) => l.id === def.listId)?.values ?? [])
      .filter((v) => v.active !== false)
      .map(({ code, label }) => ({ code, label }));
  return (def.options ?? []).map((o) => ({ code: o, label: o }));
}

export function validateDefinition(def, existing = [], ctx = {}) {
  const errors = {};
  const sameEntity = existing.filter((d) => d.entity === def.entity && d.id !== def.id);
  if (!KEY.test(def.key ?? ''))
    errors.key = 'La clé comporte 2 à 32 caractères : lettres minuscules, chiffres et souligné, en commençant par une lettre.';
  else if (RESERVED_KEYS.has(def.key)) errors.key = `La clé « ${def.key} » est réservée : choisissez-en une autre.`;
  else if (sameEntity.some((d) => d.key === def.key)) errors.key = 'Cette clé est déjà utilisée pour cette entité.';
  if (!String(def.label ?? '').trim()) errors.label = 'Le libellé est obligatoire.';
  else if (def.label.length > 60) errors.label = 'Le libellé ne doit pas dépasser 60 caractères.';
  if (!ENTITIES.some((e) => e.code === def.entity)) errors.entity = 'Entité inconnue.';
  if (!FIELD_TYPES.some((t) => t.code === def.type)) errors.type = 'Type non autorisé.';
  for (const rule of BOOLEAN_RULES)
    if (def[rule] !== undefined && typeof def[rule] !== 'boolean') errors[rule] = 'Valeur oui/non attendue.';

  if (def.type === 'list') {
    if (def.listId) {
      if (!(ctx.valueLists ?? []).some((l) => l.id === def.listId))
        errors.listId = 'Liste de valeurs inconnue : créez-la d’abord dans « Listes de valeurs ».';
    } else {
      const options = def.options ?? [];
      if (!options.length) errors.options = 'Une liste déroulante doit comporter au moins une option (ou une liste de valeurs).';
      else if (options.some((o) => typeof o !== 'string' || !o.trim() || o.length > 100))
        errors.options = 'Chaque option est un texte non vide de 100 caractères maximum.';
      else if (new Set(options).size !== options.length) errors.options = 'Les options ne doivent pas se répéter.';
    }
  }

  if (def.type === 'formula') {
    if (def.required) errors.required = 'Un champ calculé ne peut pas être obligatoire.';
    const parsed = parseFormula(def.expression);
    if (!parsed.ok) errors.expression = parsed.error;
    else {
      const others = sameEntity.filter((d) => d.active !== false);
      const unknown = parsed.refs.filter((r) => !others.some((d) => d.key === r));
      const nonNumeric = parsed.refs.filter((r) => others.some((d) => d.key === r && !['number', 'formula'].includes(d.type)));
      if (unknown.length) errors.expression = `Champ inconnu dans la formule : ${unknown.map((r) => `[${r}]`).join(', ')}.`;
      else if (nonNumeric.length)
        errors.expression = `La formule ne peut référencer que des champs numériques ou calculés (${nonNumeric.map((r) => `[${r}]`).join(', ')}).`;
      else if (formulaCycles([...others, def]).includes(def.key)) errors.expression = 'Dépendance circulaire entre champs calculés.';
    }
  }

  const known = new Set([...(CORE_FIELDS[def.entity] ?? []), ...sameEntity.map((d) => d.key)]);
  for (const rule of ['visibleWhen', 'requiredWhen']) {
    if (def[rule] === undefined) continue;
    const problems = validateCondition(def[rule], known);
    const refs = JSON.stringify(def[rule]);
    if (!problems.length && refs.includes(`"field":"${def.key}"`)) problems.push('Une condition ne peut pas porter sur le champ lui-même.');
    if (problems.length) errors[rule] = problems[0];
  }
  return errors;
}

/** Valeurs calculées des champs formule (les valeurs fournies pour ces champs sont ignorées). */
export function computeFormulas(values, defs) {
  const formulas = defs.filter((d) => d.type === 'formula' && d.active !== false);
  const out = Object.fromEntries(Object.entries(values ?? {}).filter(([k]) => !formulas.some((f) => f.key === k)));
  for (let pass = 0; pass <= formulas.length; pass += 1) {
    for (const f of formulas) {
      const parsed = parseFormula(f.expression);
      const { value } = parsed.ok ? evaluateFormula(parsed.ast, out) : { value: null };
      if (value === null) delete out[f.key];
      else out[f.key] = value;
    }
  }
  return out;
}

const forEntity = (defs, entity) => defs.filter((d) => d.entity === entity || (entity === 'project' && !d.entity));

/** Champs actifs et visibles pour une entité donnée (règle `visibleWhen` évaluée sur ses valeurs). */
export function visibleDefinitions(defs, entity = {}) {
  const all = { ...entity, ...entity.custom };
  return defs.filter((d) => d.active !== false && evaluateCondition(d.visibleWhen, all));
}

/**
 * Erreurs de validation des valeurs `values` (clé = « custom.<clé> »).
 * @param {{ entityValues?: object, previous?: object }} [options] valeurs standards de l'entité (conditions) ; anciennes valeurs (tolérance)
 */
export function validateValues(entity, values = {}, defs = [], ctx = {}, { entityValues = {}, previous = {} } = {}) {
  const errors = {};
  const own = forEntity(defs, entity);
  const all = { ...entityValues, ...values };
  for (const def of own.filter((d) => d.active !== false && d.type !== 'formula')) {
    const path = `custom.${def.key}`;
    if (!evaluateCondition(def.visibleWhen, all)) continue;
    const value = values[def.key];
    const required = def.required === true || (def.requiredWhen && evaluateCondition(def.requiredWhen, all));
    if (blank(value)) {
      if (required) errors[path] = `${def.label} : ce champ est obligatoire.`;
      continue;
    }
    const unchanged = Object.hasOwn(previous, def.key) && previous[def.key] === value;
    const fail = (message) => (errors[path] = `${def.label} : ${message}`);
    switch (def.type) {
      case 'text':
        if (typeof value !== 'string' || value.length > MAX_TEXT) fail(`texte de ${MAX_TEXT} caractères maximum.`);
        break;
      case 'number':
        if (typeof value !== 'number' || !Number.isFinite(value)) fail('nombre attendu.');
        break;
      case 'date':
        if (!isDate(value)) fail('date invalide, format attendu AAAA-MM-JJ.');
        break;
      case 'list':
        if (!optionsOf(def, ctx.valueLists).some((o) => o.code === value) && !unchanged) fail('valeur non autorisée.');
        break;
      case 'boolean':
        if (typeof value !== 'boolean') fail('valeur oui/non attendue.');
        break;
      case 'user':
        if (ctx.resourceIds && !ctx.resourceIds.has(value) && !unchanged) fail('personne introuvable.');
        break;
      case 'link':
        if (!isLink(value)) fail('lien invalide (adresse http ou https).');
        break;
      default:
    }
  }
  const known = new Set(own.map((d) => d.key));
  for (const key of Object.keys(values)) if (!known.has(key)) errors[`custom.${key}`] = `Champ personnalisé inconnu : ${key}.`;
  return errors;
}

export function displayValue(def, value, ctx = {}) {
  if (blank(value)) return '—';
  if (def.type === 'boolean') return value ? 'Oui' : 'Non';
  if (def.type === 'list') return optionsOf(def, ctx.valueLists).find((o) => o.code === value)?.label ?? String(value);
  if (def.type === 'user') return ctx.resourceNames?.get(value) ?? String(value);
  if (def.type === 'number' || def.type === 'formula')
    return typeof value === 'number' ? value.toLocaleString('fr-FR', { maximumFractionDigits: 6 }) : String(value);
  if (def.type === 'date' && ctx.formatDate) return ctx.formatDate(value);
  return String(value);
}
