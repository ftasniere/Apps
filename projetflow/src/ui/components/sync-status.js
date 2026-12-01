import { h } from '../../core/dom.js';
import { icon } from '../icons/icons.js';
import { button } from './button.js';
import { badge } from './badge.js';
import { modal } from './modal.js';
import { table } from './table.js';

/** Libellé de l'indicateur selon l'état d'accès (consentement/permission) puis l'état du moteur. */
export function syncLabel(accessState, sync) {
  const byAccess = {
    unsupported: 'OneDrive indisponible (navigateur)',
    unconfigured: 'OneDrive non configuré',
    'consent-needed': 'Accès OneDrive à autoriser',
    declined: 'Mode local (OneDrive refusé)',
    'permission-needed': 'Réactiver l’accès OneDrive',
  };
  if (byAccess[accessState]) return byAccess[accessState];
  const n = sync.pending;
  return (
    {
      synced: 'À jour',
      syncing: 'Synchronisation…',
      offline: `Hors ligne · ${n} en attente`,
      permission: `Autorisation requise · ${n} en attente`,
      readonly: 'Lecture seule',
      conflict: 'Conflit à résoudre',
      error: 'Erreur de synchronisation',
      disconnected: 'OneDrive déconnecté',
    }[sync.status] ?? 'OneDrive'
  );
}

/** Indicateur de synchronisation (bouton) : le clic est géré par l'appelant. */
export function syncStatus({ access, engine, onActivate }) {
  const label = h('span', { class: 'sync-status__label' });
  const el = h(
    'button',
    { type: 'button', class: 'sync-status', 'data-role': 'sync-status', onClick: () => onActivate(access.state(), engine.state()) },
    icon('nuage'),
    label,
  );
  const paint = () => {
    const text = syncLabel(access.state(), engine.state());
    label.textContent = text;
    el.dataset.state = access.state() === 'ready' ? engine.state().status : access.state();
    el.setAttribute('aria-label', `Synchronisation OneDrive : ${text}`);
  };
  paint();
  access.onChange(paint);
  engine.onChange(paint);
  return el;
}

const when = (ts) => new Date(ts).toLocaleString('fr-FR');

/** Détail : file d'écritures en attente, conflits et synchronisation manuelle. */
export function openSyncDetails({ engine, onResolve, onSync }) {
  const body = h('div', { class: 'stack' });
  const paint = async () => {
    const entries = (await engine.queueEntries()).filter((e) => e.status === 'pending');
    const conflicts = engine.conflicts();
    const s = engine.state();
    body.replaceChildren(
      h(
        'p',
        { role: 'status' },
        'État : ',
        badge({
          label: syncLabel('ready', s),
          tone: s.status === 'synced' ? 'success' : s.status === 'conflict' || s.status === 'error' ? 'danger' : 'warning',
        }),
        s.lastSyncAt ? ` · dernière écriture : ${when(s.lastSyncAt)}` : '',
      ),
      h('h3', {}, 'File d’attente hors ligne'),
      table({
        caption: 'Écritures en attente de reprise',
        emptyText: 'Aucune écriture en attente.',
        columns: [
          { key: 'domain', label: 'Fichier' },
          { key: 'enqueuedAt', label: 'En attente depuis', render: (e) => when(e.enqueuedAt) },
          { key: 'attempts', label: 'Tentatives' },
          { key: 'lastError', label: 'Dernière erreur', render: (e) => e.lastError?.message ?? '—' },
        ],
        rows: entries,
      }),
      h('h3', {}, 'Conflits'),
      table({
        caption: 'Conflits à résoudre',
        emptyText: 'Aucun conflit.',
        columns: [
          { key: 'domain', label: 'Fichier' },
          {
            key: 'type',
            label: 'Origine',
            render: (c) => (c.type === 'copy' ? `Copie OneDrive (${c.name})` : 'Modification locale en attente'),
          },
          { key: 'conflicts', label: 'Différences', render: (c) => String(c.conflicts.length) },
          {
            key: 'id',
            label: 'Action',
            render: (c) =>
              button({
                label: 'Résoudre',
                onClick: () => onResolve(c),
                attrs: { 'data-action': 'resolve', 'aria-label': `Résoudre le conflit de ${c.domain}` },
              }),
          },
        ],
        rows: conflicts,
      }),
      h(
        'div',
        { class: 'modal__actions' },
        button({
          label: 'Synchroniser maintenant',
          variant: 'primary',
          icon: 'nuage',
          attrs: { 'data-action': 'sync-now' },
          onClick: async () => {
            await onSync();
            await paint();
          },
        }),
      ),
    );
  };
  const off = engine.onChange(() => paint());
  const dialog = modal({ title: 'Synchronisation OneDrive', children: [body], onClose: off });
  dialog.open();
  paint();
  return dialog;
}
