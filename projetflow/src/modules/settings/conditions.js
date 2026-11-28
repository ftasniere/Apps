/**
 * Règles conditionnelles : `{ field, op, value }` ou `{ all: [...] }` / `{ any: [...] }` (3 niveaux maximum).
 * Évaluation PURE et sans effet de bord : une valeur absente ou incomparable rend la comparaison fausse, jamais une erreur.
 */
import { normalizeText } from '../../core/text.js';

export const OPERATORS = Object.freeze(
  [
    { code: 'eq', label: 'est égal à' },
    { code: 'ne', label: 'est différent de' },
    { code: 'gt', label: 'est supérieur à' },
    { code: 'gte', label: 'est supérieur ou égal à' },
    { code: 'lt', label: 'est inférieur à' },
    { code: 'lte', label: 'est inférieur ou égal à' },
    { code: 'contains', label: 'contient' },
    { code: 'in', label: 'fait partie de' },
    { code: 'empty', label: 'est vide', unary: true },
    { code: 'notEmpty', label: 'est renseigné', unary: true },
  ].map((o) => Object.freeze(o)),
);

export const MAX_DEPTH = 3;
const ISO_DATE = new RegExp('^\\d{4}-\\d{2}-\\d{2}');
const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const toNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
};

const same = (a, b) => {
  const [x, y] = [toNum(a), toNum(b)];
  if (x !== null && y !== null && typeof a !== 'boolean' && typeof b !== 'boolean') return x === y;
  return a === b;
};

function compare(a, b, test) {
  const [x, y] = [toNum(a), toNum(b)];
  if (x !== null && y !== null) return test(x, y);
  if (typeof a === 'string' && typeof b === 'string' && ISO_DATE.test(a) && ISO_DATE.test(b)) return test(a < b ? -1 : a > b ? 1 : 0, 0);
  return false;
}

const TESTS = {
  eq: (a, b) => same(a, b),
  ne: (a, b) => !same(a, b),
  gt: (a, b) => compare(a, b, (x, y) => x > y),
  gte: (a, b) => compare(a, b, (x, y) => x >= y),
  lt: (a, b) => compare(a, b, (x, y) => x < y),
  lte: (a, b) => compare(a, b, (x, y) => x <= y),
  contains: (a, b) => !isEmpty(a) && normalizeText(String(a)).includes(normalizeText(String(b))),
  in: (a, b) => Array.isArray(b) && b.some((item) => same(a, item)),
};

export function evaluateCondition(condition, values = {}) {
  if (!condition) return true;
  if (Array.isArray(condition.all)) return condition.all.every((c) => evaluateCondition(c, values));
  if (Array.isArray(condition.any)) return condition.any.some((c) => evaluateCondition(c, values));
  const actual = Object.hasOwn(values, condition.field) ? values[condition.field] : undefined;
  if (condition.op === 'empty') return isEmpty(actual);
  if (condition.op === 'notEmpty') return !isEmpty(actual);
  if (isEmpty(actual) && condition.op !== 'ne') return false;
  return TESTS[condition.op]?.(actual, condition.value) ?? false;
}

/** Liste des problèmes d'une condition (vide si valide). `known` : ensemble des champs utilisables. */
export function validateCondition(condition, known, depth = 1) {
  if (condition === undefined || condition === null) return [];
  if (depth > MAX_DEPTH) return ['Condition trop imbriquée (3 niveaux maximum).'];
  if (condition.all || condition.any) {
    const list = condition.all ?? condition.any;
    if (!Array.isArray(list)) return ['Condition invalide : liste attendue.'];
    return list.flatMap((c) => validateCondition(c, known, depth + 1));
  }
  if (typeof condition.field !== 'string') return ['Condition invalide : champ manquant.'];
  const problems = [];
  if (!known.has(condition.field)) problems.push(`Condition : champ inconnu « ${condition.field} ».`);
  const op = OPERATORS.find((o) => o.code === condition.op);
  if (!op) return [...problems, 'Condition : opérateur inconnu.'];
  if (!op.unary && (condition.value === undefined || condition.value === '')) problems.push('Condition : une valeur est attendue.');
  if (op.code === 'in' && !(Array.isArray(condition.value) && condition.value.length))
    problems.push('Condition : « fait partie de » attend une liste de valeurs.');
  return problems;
}
