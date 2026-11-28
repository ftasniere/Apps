/** Documents liés à un objet du projet (risque, décision, jalon, tâche…) : navigation croisée depuis les autres modules. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { LINK_TYPES, labelOf } from '../../modules/documents/document-model.js';
import { alert } from '../components/alert.js';
import { statusBadge } from '../components/document-ui.js';
import { table } from '../components/table.js';
import { formatDate, loadingBlock } from './page-helpers.js';
import { documentsNav } from './documents.js';

export function createLinkedDocumentsPage({ docs }) {
  return function render(ctx) {
    const { type, entityId } = ctx.params;
    const host = h('div', { class: 'stack' }, loadingBlock());
    (async () => {
      try {
        const [items, directory] = await Promise.all([docs.links.forEntity(type, entityId), docs.service.directory()]);
        replace(
          host,
          h('p', {}, h('a', { href: '#/documents' }, 'Retour à la bibliothèque')),
          table({
            caption: `Documents liés (${labelOf(LINK_TYPES, type).toLowerCase()})`,
            emptyText: 'Aucun document n’est lié à cet objet.',
            columns: [
              { key: 'title', label: 'Document', render: (d) => h('a', { href: `#/documents/${d.id}` }, d.title) },
              { key: 'version', label: 'Version', render: (d) => `v${d.version}` },
              { key: 'status', label: 'Statut', render: (d) => statusBadge(d) },
              { key: 'type', label: 'Type', render: (d) => labelOf(directory.settings.types, d.type) },
              { key: 'updatedAt', label: 'Mis à jour', render: (d) => formatDate(d.updatedAt) },
            ],
            rows: items,
          }),
        );
      } catch (error) {
        replace(host, alert({ level: 'error', message: toUserMessage(error) }));
      }
    })();
    return h(
      'div',
      { class: 'stack' },
      h('h1', {}, `Documents liés : ${labelOf(LINK_TYPES, type).toLowerCase()}`),
      documentsNav('/documents'),
      host,
    );
  };
}
