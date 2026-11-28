import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { labelOf } from '../../modules/documents/document-model.js';
import { alert } from './alert.js';
import { button } from './button.js';
import { statusBadge } from './document-ui.js';
import { table } from './table.js';
import { formatDate, loadingBlock } from '../pages/page-helpers.js';

const section = (title, content) => h('section', { class: 'stack', 'aria-label': title }, h('h3', {}, title), content);

/**
 * Onglet « Documents » de la fiche projet : récents, à valider, publiés, liés aux risques et décisions, création et génération.
 * @param {{ docs: object, auth: object, projectId: string, onGenerate?: (o: object) => void }} options
 */
export function documentProjectTab({ docs, auth, projectId, onGenerate }) {
  const host = h('div', { class: 'stack' }, loadingBlock());
  (async () => {
    try {
      const [directory, list] = await Promise.all([
        docs.service.directory(),
        docs.service.list({ filters: { projectIds: [projectId] }, sort: { key: 'date', direction: 'desc' } }, { page: 1, size: 1000 }),
      ]);
      const types = directory.settings.types;
      const rows = (items, empty) =>
        table({
          caption: empty.caption,
          emptyText: empty.text,
          columns: [
            { key: 'title', label: 'Document', render: (d) => h('a', { href: `#/documents/${d.id}` }, d.title) },
            { key: 'type', label: 'Type', render: (d) => labelOf(types, d.type) },
            { key: 'version', label: 'Version', render: (d) => `v${d.version}` },
            { key: 'status', label: 'Statut', render: (d) => statusBadge(d) },
            { key: 'updatedAt', label: 'Mis à jour', render: (d) => formatDate(d.updatedAt) },
          ],
          rows: items,
        });
      const linkedTo = (...types2) => list.items.filter((d) => d.linkedEntities.some((l) => types2.includes(l.type)));
      replace(
        host,
        h(
          'div',
          { class: 'toolbar' },
          auth.can('documents.create')
            ? h(
                'a',
                { class: 'btn btn--primary', href: `#/projets/${projectId}/documents/nouveau`, 'data-action': 'new-document' },
                'Nouveau document',
              )
            : null,
          auth.can('documents.templates') && onGenerate
            ? button({ label: 'Générer depuis un modèle', onClick: () => onGenerate({ projectId }), attrs: { 'data-action': 'generate' } })
            : null,
          h(
            'a',
            { class: 'btn btn--secondary', href: `#/projets/${projectId}/documents/bibliotheque` },
            `Bibliothèque du projet (${list.total})`,
          ),
        ),
        section(
          'Documents récents',
          rows(list.items.slice(0, 5), { caption: 'Documents récents', text: 'Aucun document pour ce projet.' }),
        ),
        section(
          'Documents à valider',
          rows(
            list.items.filter((d) => ['in_review', 'to_validate'].includes(d.status)),
            { caption: 'Documents à valider', text: 'Aucun document en revue ou à valider.' },
          ),
        ),
        section(
          'Documents publiés',
          rows(
            list.items.filter((d) => d.displayStatus === 'published'),
            { caption: 'Documents publiés', text: 'Aucun document publié.' },
          ),
        ),
        section(
          'Documents liés aux risques et aux décisions',
          rows(linkedTo('risk', 'decision'), {
            caption: 'Documents liés aux risques et décisions',
            text: 'Aucun document lié à un risque ou à une décision.',
          }),
        ),
      );
    } catch (error) {
      replace(host, alert({ level: 'error', message: toUserMessage(error) }));
    }
  })();
  return host;
}
