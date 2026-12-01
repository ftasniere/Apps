/** Conversion texte ↔ structures de la fiche (éditeurs de blocs sans HTML) : fonctions pures, testées. */

/** Blocs séparés par une ligne vide ; « # » titre, « > » remarque, lignes « - » liste, sinon paragraphe. */
export function parseBlocks(text) {
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      if (chunk.startsWith('# ')) return { type: 'heading', text: chunk.slice(2).trim() };
      if (chunk.startsWith('> ')) return { type: 'note', text: chunk.replace(/^>\s?/gm, '').trim() };
      if (chunk.split('\n').every((l) => l.trim().startsWith('- ')))
        return { type: 'list', items: chunk.split('\n').map((l) => l.trim().slice(2).trim()) };
      return { type: 'paragraph', text: chunk };
    });
}
export const blocksToEditable = (blocks = []) =>
  blocks
    .map((b) =>
      b.type === 'heading'
        ? `# ${b.text}`
        : b.type === 'note'
          ? `> ${b.text}`
          : b.type === 'list'
            ? (b.items ?? []).map((i) => `- ${i}`).join('\n')
            : b.text,
    )
    .join('\n\n');

export const lines = (text) =>
  String(text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
export const csv = (text) => [
  ...new Set(
    String(text ?? '')
      .split(/[,;\n]/)
      .map((t) => t.trim())
      .filter(Boolean),
  ),
];

/** « Titre | description » par ligne ; les identifiants d'étapes existants sont conservés par position. */
export function parseSteps(text, previous = []) {
  return lines(text).map((line, i) => {
    const [title, ...rest] = line.split('|');
    return { id: previous[i]?.id ?? `st${i + 1}`, title: title.trim(), description: rest.join('|').trim() };
  });
}
export const stepsToEditable = (steps = []) => steps.map((s) => (s.description ? `${s.title} | ${s.description}` : s.title)).join('\n');

/** « Rôle | responsabilité ». */
export function parseRoles(text) {
  return lines(text).map((line) => {
    const [role, ...rest] = line.split('|');
    return { role: role.trim(), responsibility: rest.join('|').trim() };
  });
}
export const rolesToEditable = (roles = []) => roles.map((r) => (r.responsibility ? `${r.role} | ${r.responsibility}` : r.role)).join('\n');

/** « norme | référence | lien (facultatif) ». */
export function parseReferences(text) {
  return lines(text).map((line) => {
    const [standard, reference = '', url = ''] = line.split('|').map((p) => p.trim());
    return { standard, reference, ...(url ? { url } : {}) };
  });
}
export const referencesToEditable = (refs = []) =>
  refs.map((r) => [r.standard, r.reference, r.url].filter((p) => p !== undefined).join(' | ')).join('\n');

/** « titre | lien ». */
export function parseLinks(text) {
  return lines(text).map((line) => {
    const [title, url = ''] = line.split('|').map((p) => p.trim());
    return { title, url, kind: 'resource' };
  });
}
export const linksToEditable = (links = []) => links.map((l) => `${l.title} | ${l.url}`).join('\n');
