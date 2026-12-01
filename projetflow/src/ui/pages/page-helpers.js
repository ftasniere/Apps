import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { modal } from '../components/modal.js';

export const loadingBlock = (text = 'Chargement…') => h('p', { role: 'status', class: 'loading' }, text);

/** Format d'affichage défini par le paramétrage (organisation) : appliqué à toutes les pages. */
const display = { dateFormat: 'DD/MM/YYYY', timezone: undefined };
export function setDisplayFormat({ dateFormat = 'DD/MM/YYYY', timezone } = {}) {
  display.dateFormat = dateFormat;
  display.timezone = timezone;
}
const pad = (n) => String(n).padStart(2, '0');
const layout = (y, m, d) => display.dateFormat.replace('YYYY', y).replace('MM', pad(m)).replace('DD', pad(d));

export const formatDate = (iso) => {
  const m = new RegExp('^(\\d{4})-(\\d{2})-(\\d{2})').exec(iso ?? '');
  return m ? layout(m[1], Number(m[2]), Number(m[3])) : '—';
};
export const formatDateTime = (iso) => {
  if (!iso) return '—';
  const date = new Date(iso);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: display.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${layout(parts.year, Number(parts.month), Number(parts.day))} ${parts.hour}:${parts.minute}`;
};
export const todayOf = (now) => new Date(now()).toISOString().slice(0, 10);

/** Erreur de chargement : message clair ; si le dossier OneDrive n'est pas connecté, renvoie vers l'état de la connexion. */
export function dataError(error, { onOpenLocation } = {}) {
  if (error?.code === 'E_FS_NOT_CONNECTED') {
    return h(
      'div',
      { class: 'stack', 'data-role': 'not-connected' },
      alert({
        level: 'warning',
        title: 'Données indisponibles',
        message: 'Le dossier OneDrive n’est pas connecté sur ce poste : les projets ne peuvent pas être lus.',
      }),
      onOpenLocation ? button({ label: 'Voir l’état de la connexion OneDrive', icon: 'nuage', onClick: onOpenLocation }) : null,
    );
  }
  return alert({ level: 'error', message: toUserMessage(error) });
}

/**
 * Confirmation avant une action sensible. `reasonLabel` ajoute un champ « motif » facultatif.
 * @param {{ title: string, message: string, confirmLabel: string, danger?: boolean, reasonLabel?: string, onConfirm: (reason?: string) => Promise<void> }} options
 */
export function confirmDialog({ title, message, confirmLabel, danger = false, reasonLabel, onConfirm }) {
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const reason = reasonLabel ? h('input', { class: 'input', name: 'reason', id: 'confirm-reason', maxlength: 200 }) : null;
  const confirm = button({
    label: confirmLabel,
    variant: danger ? 'danger' : 'primary',
    attrs: { 'data-action': 'confirm' },
    onClick: async () => {
      confirm.disabled = true;
      error.hidden = true;
      try {
        await onConfirm(reason?.value.trim() || undefined);
        dialog.close();
      } catch (e) {
        error.textContent = toUserMessage(e);
        error.hidden = false;
        confirm.disabled = false;
      }
    },
  });
  const dialog = modal({
    title,
    children: [
      h(
        'div',
        { class: 'stack' },
        h('p', {}, message),
        reason ? h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'confirm-reason' }, reasonLabel), reason) : null,
        error,
        h(
          'div',
          { class: 'modal__actions' },
          button({ label: 'Annuler', variant: 'ghost', onClick: () => dialog.close(), attrs: { 'data-action': 'cancel' } }),
          confirm,
        ),
      ),
    ],
  });
  dialog.open();
  return dialog;
}
