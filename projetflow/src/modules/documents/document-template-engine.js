/**
 * Moteur de modèles de documents : variables FERMÉES (aucune expression, aucun code), blocs répétés, rendu Markdown / HTML.
 * Fonctions PURES. Règle de sécurité : toute valeur est traitée comme du TEXTE (aplatie, échappée en HTML, jamais réinterprétée).
 */
export const MAX_BODY = 20_000;

export const VARIABLES = Object.freeze(
  [
    ['projet.nom', 'Nom du projet'],
    ['projet.code', 'Code du projet'],
    ['projet.description', 'Description du projet'],
    ['projet.sponsor', 'Sponsor'],
    ['projet.chef', 'Chef de projet'],
    ['projet.debut', 'Début prévu'],
    ['projet.fin', 'Fin prévue'],
    ['projet.phase', 'Phase'],
    ['projet.statut', 'Statut'],
    ['projet.avancement', 'Avancement'],
    ['projet.budget.prevu', 'Budget prévu'],
    ['projet.budget.engage', 'Budget engagé'],
    ['projet.budget.consomme', 'Budget consommé'],
    ['document.titre', 'Titre du document'],
    ['document.version', 'Version du document'],
    ['organisation.nom', 'Nom de l’organisation'],
    ['date.jour', 'Date du jour'],
  ].map(([name, label]) => Object.freeze({ name, label })),
);
/** Blocs répétés : liste → variables disponibles pour chaque élément. */
export const BLOCKS = Object.freeze({
  risques: Object.freeze([
    ['titre', 'Titre du risque'],
    ['criticite', 'Criticité'],
    ['statut', 'Statut'],
  ]),
  decisions: Object.freeze([
    ['sujet', 'Sujet de la décision'],
    ['statut', 'Statut'],
    ['date', 'Date'],
  ]),
  jalons: Object.freeze([
    ['nom', 'Nom du jalon'],
    ['date', 'Date'],
  ]),
});
const VARIABLE_NAMES = new Set(VARIABLES.map((v) => v.name));
const TOKEN = /\{\{\s*([#/]?)\s*([A-Za-z][\w.]*)\s*\}\}/g;

/** Analyse : nœuds { text | var | block } et liste de problèmes. */
function parse(body, { names = VARIABLE_NAMES, blocks: blockDefs = BLOCKS } = {}) {
  const problems = [];
  const root = [];
  let stack = [{ name: null, children: root }];
  let last = 0;
  const push = (node) => stack.at(-1).children.push(node);
  for (const match of String(body ?? '').matchAll(TOKEN)) {
    if (match.index > last) push({ type: 'text', value: body.slice(last, match.index) });
    last = match.index + match[0].length;
    const [, kind, name] = match;
    const open = stack.at(-1).name;
    if (kind === '#') {
      if (!Object.hasOwn(blockDefs, name)) problems.push(`Bloc inconnu : « ${name} ».`);
      else if (open) problems.push(`Les blocs ne peuvent pas être imbriqués (« ${name} » dans « ${open} »).`);
      const node = { type: 'block', name, children: [] };
      push(node);
      stack = [...stack, node];
    } else if (kind === '/') {
      if (!open || open !== name)
        problems.push(
          open ? `Fin de bloc inattendue : {{/${name}}} (le bloc ouvert est « ${open} »).` : `{{/${name}}} sans bloc ouvert au début.`,
        );
      else stack = stack.slice(0, -1);
    } else {
      const item = open && Object.hasOwn(blockDefs, open) ? blockDefs[open].some(([n]) => n === name) : false;
      if (!names.has(name) && !item) {
        const elsewhere = Object.values(blockDefs).some((list) => list.some(([n]) => n === name));
        problems.push(
          elsewhere ? `Variable « ${name} » : utilisable seulement dans le bloc qui la définit.` : `Variable inconnue : « ${name} ».`,
        );
      }
      push({ type: 'var', name });
    }
  }
  if (last < String(body ?? '').length) push({ type: 'text', value: body.slice(last) });
  if (stack.length > 1) problems.push(`Le bloc « ${stack.at(-1).name} » n’est pas fermé ({{/${stack.at(-1).name}}} manquant).`);
  return { root, problems };
}

/**
 * @param {string} body
 * @param {{ names: Set<string>, blocks: Record<string, string[][]> }} [vocab] vocabulaire fermé (par défaut : documents) ; voir `vocabularyOf`
 * @returns {string[]} messages d'erreur en français (vide si le modèle est valide)
 */
export function validateBody(body, vocab) {
  const problems = [];
  if (String(body ?? '').length > MAX_BODY) problems.push(`Le modèle ne doit pas dépasser ${MAX_BODY.toLocaleString('fr-FR')} caractères.`);
  problems.push(...parse(body, vocab).problems);
  return [...new Set(problems)];
}

const lookup = (data, path) => {
  let value = data;
  for (const part of path.split('.')) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, part)) return undefined;
    value = value[part];
  }
  return value;
};
const flat = (value) => {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text === '' ? '—' : text;
};

function renderNodes(nodes, data, scope = null) {
  let out = '';
  for (const node of nodes) {
    if (node.type === 'text') out += node.value;
    else if (node.type === 'var') out += flat(scope && Object.hasOwn(scope, node.name) ? scope[node.name] : lookup(data, node.name));
    else if (node.type === 'block')
      for (const item of Array.isArray(data?.[node.name]) ? data[node.name] : []) out += renderNodes(node.children, data, item);
  }
  return out;
}
export const renderBody = (body, data, vocab) =>
  renderNodes(parse(body, vocab).root, data)
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Markdown restreint → blocs { h1 | h2 | h3 | p | li }. */
export function parseBlocks(markdown) {
  const blocks = [];
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ type: 'p', text: paragraph.join(' ') });
    paragraph = [];
  };
  for (const raw of String(markdown ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (!line) flush();
    else if (heading) {
      flush();
      blocks.push({ type: `h${heading[1].length}`, text: heading[2] });
    } else if (item) {
      flush();
      blocks.push({ type: 'li', text: item[1] });
    } else paragraph.push(line);
  }
  flush();
  return blocks;
}
export function toMarkdown(blocks) {
  const prefix = { h1: '# ', h2: '## ', h3: '### ', li: '- ', p: '' };
  return blocks
    .map((b, i) => `${b.type === 'li' && blocks[i - 1]?.type === 'li' ? '' : i ? '\n' : ''}${prefix[b.type]}${b.text}`)
    .join('\n');
}

export const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Document HTML autonome : contenu échappé, aucun script, CSP restrictive intégrée (rien n'est chargé ni exécuté). */
export function toHtml(blocks, { title = '', lang = 'fr' } = {}) {
  const body = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.type === 'li') {
      if (blocks[i - 1]?.type !== 'li') body.push('<ul>');
      body.push(`<li>${escapeHtml(b.text)}</li>`);
      if (blocks[i + 1]?.type !== 'li') body.push('</ul>');
    } else body.push(`<${b.type}>${escapeHtml(b.text)}</${b.type}>`);
  }
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;line-height:1.5;color:#1b2330}h1,h2,h3{line-height:1.2}</style>
</head>
<body>
${body.join('\n')}
</body>
</html>
`;
}

/** Vocabulaire fermé d'un autre module (ex. communication) : liste de variables `{ name, label }` et blocs répétés. */
export const vocabularyOf = (variables, blocks) => ({ names: new Set(variables.map((v) => v.name)), blocks });
