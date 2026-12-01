import { h } from '../../core/dom.js';
import { LINK_TYPES, labelOf } from '../../modules/documents/document-model.js';
import { button } from './button.js';
import { table } from './table.js';

/**
 * Panneau des objets liés à un document (projet, phase, jalon, livrable, tâche, risque, décision, changement, réunion) :
 * navigation vers l'objet, ajout par sélecteur, retrait.
 * @param {{ links: object[], candidates: object[], canWrite: boolean, onLink: (link: object) => Promise<void>, onUnlink: (link: object) => Promise<void> }} options
 */
export function documentLinkPanel({ links, candidates, canWrite, onLink, onUnlink }) {
  const free = candidates.filter((c) => !links.some((l) => l.type === c.type && l.id === c.id));
  const select = h(
    'select',
    { class: 'input', name: 'target', 'aria-label': 'Objet à lier' },
    ...LINK_TYPES.flatMap(({ code, label }) => {
      const group = free.filter((c) => c.type === code);
      return group.length ? [h('optgroup', { label }, ...group.map((c) => h('option', { value: `${c.type}|${c.id}` }, c.label)))] : [];
    }),
  );
  return h(
    'section',
    { class: 'stack', 'aria-label': 'Documents liés et objets liés' },
    table({
      caption: 'Objets liés',
      emptyText: 'Aucun objet lié : ce document est orphelin.',
      columns: [
        { key: 'type', label: 'Type', render: (l) => labelOf(LINK_TYPES, l.type) },
        { key: 'label', label: 'Objet', render: (l) => (l.missing ? h('span', {}, l.label) : h('a', { href: `#${l.route}` }, l.label)) },
        {
          key: 'actions',
          label: 'Actions',
          render: (l) =>
            canWrite
              ? button({
                  label: 'Retirer',
                  variant: 'ghost',
                  attrs: { 'data-action': 'unlink', 'aria-label': `Retirer le lien vers « ${l.label} »` },
                  onClick: () => onUnlink(l),
                })
              : '—',
        },
      ],
      rows: links,
    }),
    canWrite
      ? h(
          'form',
          {
            class: 'filters',
            'aria-label': 'Ajouter un lien',
            onSubmit: async (e) => {
              e.preventDefault();
              const [type, id] = select.value.split('|');
              if (type && id) await onLink({ type, id });
            },
          },
          h('label', {}, 'Lier à ', select),
          button({ label: 'Ajouter le lien', type: 'submit', attrs: { 'data-action': 'link', disabled: free.length === 0 } }),
        )
      : null,
  );
}
