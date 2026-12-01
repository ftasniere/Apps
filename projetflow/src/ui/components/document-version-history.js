import { h } from '../../core/dom.js';
import { button } from './button.js';
import { badge } from './badge.js';
import { table } from './table.js';
import { DOC_STATUSES, labelOf } from '../../modules/documents/document-model.js';
import { formatDateTime } from '../pages/page-helpers.js';

const FIELD_LABELS = {
  title: 'Titre',
  description: 'Description',
  type: 'Type',
  category: 'Catégorie',
  phase: 'Phase',
  language: 'Langue',
  reference: 'Référence',
  ownerId: 'Responsable',
  validatorId: 'Validateur',
  reviewers: 'Relecteurs',
  contributors: 'Contributeurs',
  tags: 'Tags',
  keywords: 'Mots-clés',
  confidentiality: 'Confidentialité',
  retentionYears: 'Conservation (ans)',
  expiresAt: 'Expiration',
  sourceType: 'Type de source',
  sourceUrl: 'Source',
  oneDriveItemId: 'Identifiant OneDrive',
  fileName: 'Fichier',
  fileSize: 'Taille',
  mimeType: 'Type MIME',
  checksum: 'Empreinte',
  indexedText: 'Texte indexé',
  customFields: 'Champs personnalisés',
};
const show = (v) =>
  v === undefined || v === null || v === ''
    ? '—'
    : Array.isArray(v)
      ? v.length
        ? v.join(', ')
        : '—'
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);

/**
 * Historique des versions : tableau, comparaison des métadonnées entre deux versions, restauration (motif obligatoire).
 * @param {{ history: object[], canWrite: boolean, onCompare: (a: string, b: string) => Promise<object[]>,
 *   onRestore: (version: string) => void, onNewVersion?: () => void }} options
 */
export function documentVersionHistory({ history, canWrite, onCompare, onRestore, onNewVersion }) {
  const result = h('div', { 'aria-live': 'polite', 'data-role': 'diff' });
  const versions = history.map((v) => v.version);
  const select = (name, value) =>
    h(
      'select',
      { class: 'input', name, 'aria-label': name === 'a' ? 'Version de départ' : 'Version à comparer' },
      ...versions.map((v) => h('option', { value: v, selected: v === value }, `v${v}`)),
    );
  const a = select('a', versions[1] ?? versions[0]);
  const b = select('b', versions[0]);

  const compare = async () => {
    const diff = await onCompare(a.value, b.value);
    result.replaceChildren(
      diff.length
        ? table({
            caption: `Écarts entre v${a.value} et v${b.value}`,
            columns: [
              { key: 'field', label: 'Champ', render: (d) => FIELD_LABELS[d.field] ?? d.field },
              { key: 'from', label: `v${a.value}`, render: (d) => show(d.from) },
              { key: 'to', label: `v${b.value}`, render: (d) => show(d.to) },
            ],
            rows: diff,
          })
        : h('p', { class: 'empty', role: 'status' }, 'Aucun écart de métadonnées entre ces deux versions.'),
    );
  };

  return h(
    'section',
    { class: 'stack', 'aria-label': 'Historique des versions' },
    h(
      'div',
      { class: 'toolbar' },
      onNewVersion
        ? button({ label: 'Nouvelle version', variant: 'primary', onClick: onNewVersion, attrs: { 'data-action': 'new-version' } })
        : null,
    ),
    table({
      caption: 'Versions du document',
      columns: [
        {
          key: 'version',
          label: 'Version',
          render: (v) =>
            h('strong', {}, `v${v.version}`, v.current ? h('span', { class: 'visually-hidden' }, ' (version courante)') : null),
        },
        {
          key: 'status',
          label: 'Statut',
          render: (v) => badge({ label: labelOf(DOC_STATUSES, v.status), tone: v.current ? 'info' : 'neutral' }),
        },
        { key: 'at', label: 'Date', render: (v) => formatDateTime(v.at) },
        { key: 'reason', label: 'Motif', render: (v) => v.reason || '—' },
        {
          key: 'actions',
          label: 'Actions',
          render: (v) =>
            !v.current && canWrite
              ? button({
                  label: 'Restaurer',
                  variant: 'ghost',
                  attrs: { 'data-action': 'restore', 'data-version': v.version, 'aria-label': `Restaurer la version ${v.version}` },
                  onClick: () => onRestore(v.version),
                })
              : '—',
        },
      ],
      rows: history,
    }),
    versions.length > 1
      ? h(
          'form',
          { class: 'filters', 'aria-label': 'Comparer deux versions', onSubmit: (e) => (e.preventDefault(), compare()) },
          h('div', { class: 'form-grid' }, h('label', {}, 'Comparer ', a), h('label', {}, 'avec ', b)),
          button({ label: 'Comparer', type: 'submit', attrs: { 'data-action': 'compare' } }),
        )
      : h('p', { class: 'field__hint' }, 'Une seule version : rien à comparer.'),
    result,
  );
}
