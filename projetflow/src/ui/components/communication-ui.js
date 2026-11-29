/** Éléments d'interface partagés par les écrans « communication » : navigation, badges, sélecteur de projet, dates. */
import { h, uniqueId } from '../../core/dom.js';
import { COMM_STATUSES, SUPPORT_LEVELS, labelOf } from '../../modules/communication/communication-model.js';
import { badge } from './badge.js';

const STATUS_TONE = { draft: 'neutral', in_review: 'info', validated: 'success', scheduled: 'info', sent: 'success', archived: 'neutral' };

export const COMMUNICATION_LINKS = Object.freeze([
  ['/communication', 'Tableau de bord'],
  ['/communication/plan', 'Plan'],
  ['/communication/parties-prenantes', 'Parties prenantes'],
  ['/communication/matrice', 'Matrice'],
  ['/communication/liste', 'Communications'],
  ['/communication/reunions', 'Réunions'],
  ['/communication/notifications', 'Notifications'],
  ['/communication/diffusions', 'Historique des diffusions'],
]);

/** Navigation entre les écrans du module (le lien courant est marqué par aria-current). */
export const communicationNav = (current) =>
  h(
    'nav',
    { class: 'toolbar', 'aria-label': 'Écrans de la communication' },
    ...COMMUNICATION_LINKS.map(([path, label]) =>
      h(
        'a',
        {
          class: path === current ? 'btn btn--primary' : 'btn btn--secondary',
          href: `#${path}`,
          'aria-current': path === current ? 'page' : null,
        },
        label,
      ),
    ),
  );

/** Statut AFFICHÉ : le libellé précise le retard (jamais la couleur seule). */
export const commStatusBadge = (c) =>
  badge({
    label: `${labelOf(COMM_STATUSES, c.status)}${c.late ? ' (en retard)' : ''}`,
    tone: c.late ? 'danger' : (STATUS_TONE[c.status] ?? 'neutral'),
  });
export const supportBadge = (code) =>
  badge({
    label: labelOf(SUPPORT_LEVELS, code),
    tone: ['supporter', 'champion'].includes(code) ? 'success' : ['opponent', 'reluctant'].includes(code) ? 'warning' : 'neutral',
  });

export const optionsOf = (items) => items.map((i) => ({ value: i.code, label: i.label }));

/** Sélecteur de projet libellé ; `onChange(projectId)`. */
export function projectSelect({ projects, value, onChange, label = 'Projet', name = null }) {
  const id = uniqueId('cps');
  const select = h(
    'select',
    { class: 'input', id, name, onChange: () => onChange(select.value) },
    ...projects.map((p) => h('option', { value: p.id, selected: p.id === value }, `${p.code} — ${p.name}`)),
  );
  return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), select);
}

/** Saisie « datetime-local » ↔ valeur stockée (ISO) : l'heure est conservée telle que saisie, sans conversion de fuseau. */
export const toStored = (local) => (local ? (local.length === 16 ? `${local}:00Z` : local) : null);
export const toLocalInput = (iso) => (iso ? iso.slice(0, 16) : '');
