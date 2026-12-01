/** Éléments d'interface partagés par les écrans « documents » : badges, listes de personnes, lien source, tailles. */
import { h, uniqueId } from '../../core/dom.js';
import { safeHref } from '../../core/safe-link.js';
import { CONFIDENTIALITY_LEVELS, DOC_STATUSES, SOURCE_TYPES, labelOf } from '../../modules/documents/document-model.js';
import { badge } from './badge.js';

const STATUS_TONE = {
  draft: 'neutral',
  in_review: 'info',
  to_validate: 'warning',
  validated: 'success',
  published: 'success',
  obsolete: 'warning',
  archived: 'neutral',
  deleted: 'danger',
};
const CONFIDENTIALITY_TONE = { public: 'success', internal: 'neutral', restricted: 'warning', confidential: 'danger' };

/** Statut AFFICHÉ (un document expiré est signalé obsolète) ; le libellé précise l'expiration (jamais la couleur seule). */
export function statusBadge(doc) {
  const shown = doc.displayStatus ?? doc.status;
  const expired = shown !== doc.status;
  return badge({ label: `${labelOf(DOC_STATUSES, shown)}${expired ? ' (expiré)' : ''}`, tone: STATUS_TONE[shown] ?? 'neutral' });
}
export const confidentialityBadge = (level) =>
  badge({ label: labelOf(CONFIDENTIALITY_LEVELS, level), tone: CONFIDENTIALITY_TONE[level] ?? 'neutral' });
export const optionsOf = (items) => items.map((i) => ({ value: i.code, label: i.label }));
export const sourceLabel = (code) => (code ? labelOf(SOURCE_TYPES, code) : '—');

/** Taille lisible (octets → Ko / Mo). */
export function formatBytes(n) {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return `${n} o`;
  return n < 1024 * 1024 ? `${(n / 1024).toFixed(1).replace('.', ',')} Ko` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

/** Lien vers la source : http(s) uniquement, ouvert sans référent ; sinon texte inerte. */
export function sourceLink(doc) {
  if (!doc.sourceUrl) return h('span', {}, '—');
  const href = safeHref(doc.sourceUrl);
  return href
    ? h(
        'a',
        { href, target: '_blank', rel: 'noopener noreferrer' },
        doc.fileName || href,
        h('span', { class: 'visually-hidden' }, ' (s’ouvre dans un nouvel onglet)'),
      )
    : h('span', {}, `${doc.sourceUrl} (lien non autorisé)`);
}

/** Ensemble de cases à cocher (une par personne) : noms `${prefix}.${id}` lus par `readChecklist`. */
export function peopleChecklist({ legend, prefix, people, selected = [] }) {
  const id = uniqueId('pc');
  return h(
    'fieldset',
    { class: 'field', 'aria-describedby': people.length ? null : `${id}-hint` },
    h('legend', { class: 'field__label' }, legend),
    h(
      'div',
      { class: 'checklist' },
      ...people.map((p) =>
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: `${prefix}.${p.id}`, checked: selected.includes(p.id) }),
          ` ${p.displayName}`,
        ),
      ),
    ),
    people.length ? null : h('p', { class: 'field__hint', id: `${id}-hint` }, 'Aucune personne : ajoutez-en dans un projet.'),
  );
}
export const readChecklist = (values, prefix) =>
  Object.entries(values)
    .filter(([k, v]) => k.startsWith(`${prefix}.`) && v === true)
    .map(([k]) => k.slice(prefix.length + 1));

/** Empreinte SHA-256 d'un fichier choisi par l'utilisateur (le fichier n'est jamais envoyé nulle part). */
export async function checksumOf(file) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return `sha256:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}
