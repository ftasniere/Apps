/** Aperçu d'un document généré : blocs { h1|h2|h3|p|li } → éléments DOM. Jamais d'innerHTML : tout est du texte. */
import { h } from '../../core/dom.js';

export function documentPreview(blocks, { label = 'Aperçu du document' } = {}) {
  const nodes = [];
  let list = null;
  for (const block of blocks) {
    if (block.type === 'li') {
      if (!list) {
        list = h('ul', {});
        nodes.push(list);
      }
      list.append(h('li', {}, block.text));
    } else {
      list = null;
      // Les titres de l'aperçu restent sous le h1 de la page : niveaux décalés (h2 → h4) pour ne pas casser le plan du document.
      const tag = { h1: 'h3', h2: 'h4', h3: 'h5' }[block.type] ?? 'p';
      nodes.push(h(tag, {}, block.text));
    }
  }
  return h('section', { class: 'document-preview', 'aria-label': label, tabindex: '0' }, ...nodes);
}
