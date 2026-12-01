/**
 * Formules des champs calculés : petit langage SÛR (analyseur propre, aucun `eval`, aucun JavaScript).
 * Nombres (virgule décimale acceptée), références [clé], + - * /, parenthèses, négation,
 * si(condition, alors, sinon) avec > < >= <= = <>, somme(), min(), max(), arrondi(x[, décimales]).
 * Séparateur d'arguments : « ; » ou « , » suivie d'un espace (« 1,5 » reste un nombre décimal).
 */
export const MAX_LENGTH = 300;
const MAX_DEPTH = 20;
const KEY = new RegExp('^[a-z][a-z0-9_]{0,31}$');
const FUNCTIONS = { si: [3, 3], somme: [1, 20], min: [1, 20], max: [1, 20], arrondi: [1, 2] };

class FormulaError extends Error {}

function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === ' ' || c === '\t') {
      i += 1;
      continue;
    }
    const number = new RegExp('^\\d+(?:[.,]\\d+)?').exec(text.slice(i));
    if (number) {
      tokens.push({ t: 'num', v: Number(number[0].replace(',', '.')), at: i });
      i += number[0].length;
      continue;
    }
    if (c === '[') {
      const end = text.indexOf(']', i);
      if (end === -1) throw new FormulaError(`Référence non fermée à la position ${i + 1}.`);
      const key = text.slice(i + 1, end);
      if (!KEY.test(key)) throw new FormulaError(`Référence invalide « [${key}] » (lettres minuscules, chiffres et souligné).`);
      tokens.push({ t: 'ref', v: key, at: i });
      i = end + 1;
      continue;
    }
    const word = new RegExp('^[a-z]+').exec(text.slice(i));
    if (word) {
      tokens.push({ t: 'fn', v: word[0], at: i });
      i += word[0].length;
      continue;
    }
    const two = text.slice(i, i + 2);
    if (['>=', '<=', '<>'].includes(two)) {
      tokens.push({ t: 'cmp', v: two, at: i });
      i += 2;
      continue;
    }
    if ('+-*/()'.includes(c)) tokens.push({ t: c, at: i });
    else if (c === '>' || c === '<' || c === '=') tokens.push({ t: 'cmp', v: c, at: i });
    else if (c === ';' || c === ',') tokens.push({ t: ';', at: i });
    else throw new FormulaError(`Caractère non autorisé « ${c} » à la position ${i + 1}.`);
    i += 1;
  }
  return tokens;
}

function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const take = (type) => {
    if (peek()?.t !== type)
      throw new FormulaError(`« ${type} » attendu${peek() ? ` à la position ${peek().at + 1}` : ' en fin de formule'}.`);
    return tokens[p++];
  };
  const guard = (depth) => {
    if (depth > MAX_DEPTH) throw new FormulaError('Formule trop imbriquée.');
  };
  function expr(depth) {
    guard(depth);
    let left = term(depth);
    while (peek() && (peek().t === '+' || peek().t === '-')) {
      const op = tokens[p++].t;
      left = { t: 'bin', op, l: left, r: term(depth) };
    }
    return left;
  }
  function term(depth) {
    let left = unary(depth);
    while (peek() && (peek().t === '*' || peek().t === '/')) {
      const op = tokens[p++].t;
      left = { t: 'bin', op, l: left, r: unary(depth) };
    }
    return left;
  }
  function unary(depth) {
    guard(depth);
    if (peek()?.t === '-') {
      p += 1;
      return { t: 'neg', x: unary(depth + 1) };
    }
    return primary(depth);
  }
  function primary(depth) {
    const tok = peek();
    if (!tok) throw new FormulaError('Expression incomplète en fin de formule.');
    if (tok.t === 'num') return ((p += 1), { t: 'num', v: tok.v });
    if (tok.t === 'ref') return ((p += 1), { t: 'ref', k: tok.v });
    if (tok.t === '(') {
      p += 1;
      const inner = expr(depth + 1);
      take(')');
      return inner;
    }
    if (tok.t === 'fn') {
      const range = Object.hasOwn(FUNCTIONS, tok.v) ? FUNCTIONS[tok.v] : null;
      if (!range) throw new FormulaError(`Fonction inconnue « ${tok.v} » (si, somme, min, max, arrondi).`);
      p += 1;
      take('(');
      const args = [];
      do {
        if (args.length) take(';');
        const first = expr(depth + 1);
        if (tok.v === 'si' && args.length === 0) {
          const cmp = take('cmp');
          args.push({ t: 'cmp', op: cmp.v, l: first, r: expr(depth + 1) });
        } else args.push(first);
      } while (peek()?.t === ';');
      take(')');
      if (args.length < range[0] || args.length > range[1])
        throw new FormulaError(`« ${tok.v} » attend ${range[0] === range[1] ? range[0] : `${range[0]} à ${range[1]}`} argument(s).`);
      return { t: 'fn', name: tok.v, args };
    }
    throw new FormulaError(`Élément inattendu à la position ${tok.at + 1}.`);
  }
  const ast = expr(1);
  if (p < tokens.length) throw new FormulaError(`Élément inattendu à la position ${tokens[p].at + 1}.`);
  return ast;
}

function collectRefs(node, out = []) {
  if (node.t === 'ref' && !out.includes(node.k)) out.push(node.k);
  for (const child of [node.l, node.r, node.x, ...(node.args ?? [])]) if (child) collectRefs(child, out);
  return out;
}

/** @returns {{ ok: true, ast: object, refs: string[] } | { ok: false, error: string }} */
export function parseFormula(text) {
  const source = String(text ?? '');
  if (!source.trim()) return { ok: false, error: 'La formule est vide.' };
  if (source.length > MAX_LENGTH) return { ok: false, error: `La formule est trop longue (${MAX_LENGTH} caractères maximum).` };
  try {
    const ast = parse(tokenize(source));
    return { ok: true, ast, refs: collectRefs(ast) };
  } catch (error) {
    if (error instanceof FormulaError) return { ok: false, error: error.message };
    throw error;
  }
}

class Blank extends Error {}

const num = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
};

function run(node, values) {
  switch (node.t) {
    case 'num':
      return node.v;
    case 'ref': {
      const v = Object.hasOwn(values, node.k) ? num(values[node.k]) : null;
      if (v === null) throw new Blank();
      return v;
    }
    case 'neg':
      return -run(node.x, values);
    case 'bin': {
      const [a, b] = [run(node.l, values), run(node.r, values)];
      if (node.op === '+') return a + b;
      if (node.op === '-') return a - b;
      if (node.op === '*') return a * b;
      if (b === 0) throw new FormulaError('Division par zéro.');
      return a / b;
    }
    case 'cmp': {
      const [a, b] = [run(node.l, values), run(node.r, values)];
      return { '>': a > b, '<': a < b, '>=': a >= b, '<=': a <= b, '=': a === b, '<>': a !== b }[node.op];
    }
    case 'fn': {
      const { name, args } = node;
      if (name === 'si') return run(args[0], values) ? run(args[1], values) : run(args[2], values);
      const list = args.map((a) => run(a, values));
      if (name === 'somme') return list.reduce((s, x) => s + x, 0);
      if (name === 'min') return Math.min(...list);
      if (name === 'max') return Math.max(...list);
      const digits = list[1] ?? 0;
      return Math.round(list[0] * 10 ** digits) / 10 ** digits;
    }
    default:
      throw new FormulaError('Formule invalide.');
  }
}

/** @returns {{ value: number|null, error?: string }} valeur vide si une référence est vide ; erreur si le calcul est impossible */
export function evaluateFormula(ast, values = {}) {
  try {
    const value = run(ast, values);
    return Number.isFinite(value) ? { value } : { value: null, error: 'Résultat invalide.' };
  } catch (error) {
    if (error instanceof Blank) return { value: null };
    if (error instanceof FormulaError) return { value: null, error: error.message };
    throw error;
  }
}

/** Clés des champs formule qui participent à une dépendance circulaire (triées). */
export function formulaCycles(fields) {
  const formulas = new Map();
  for (const f of fields.filter((x) => x.type === 'formula')) {
    const parsed = parseFormula(f.expression);
    formulas.set(f.key, parsed.ok ? parsed.refs.filter((r) => fields.some((o) => o.key === r && o.type === 'formula')) : []);
  }
  const reaches = (from, target, seen = new Set()) => {
    for (const next of formulas.get(from) ?? []) {
      if (next === target) return true;
      if (!seen.has(next)) {
        seen.add(next);
        if (reaches(next, target, seen)) return true;
      }
    }
    return false;
  };
  return [...formulas.keys()].filter((key) => reaches(key, key)).sort();
}
