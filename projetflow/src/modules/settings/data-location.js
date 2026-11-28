import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { ROLES_LIMIT_NOTICE } from '../../security/notice.js';
import { button } from '../../ui/components/button.js';
import { card } from '../../ui/components/card.js';
import { alert } from '../../ui/components/alert.js';
import { oneDriveFolderPicker } from '../../ui/components/onedrive-folder-picker.js';
import { syncLabel } from '../../ui/components/sync-status.js';

const STATUS = { never: 'Jamais synchronisé', ok: 'Dernier accès réussi', error: 'Dernier accès en erreur' };

/**
 * « Emplacement des données » (Administrateur, `onedrive.select-folder`). Les actions sont re-vérifiées
 * par les services (access.*), pas seulement par l'interface.
 */
export function createDataLocationView({ access, location, engine, notifier, supported, onShowConsent, onShowDetails }) {
  return function render() {
    const isSupported = typeof supported === 'function' ? supported : () => supported;
    const supportedNow = isSupported();
    const info = h('div', { class: 'stack' }, 'Chargement…');
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Emplacement des données'));
    if (!supportedNow)
      root.append(
        alert({
          level: 'warning',
          message: 'Ce navigateur ne permet pas de choisir un dossier. Utilisez Microsoft Edge ou Google Chrome.',
        }),
      );

    const run = (task, success) => async () => {
      try {
        const result = await task();
        if (success) notifier.notify({ level: 'success', message: typeof success === 'function' ? success(result) : success });
      } catch (error) {
        if (error?.code !== 'E_FS_CANCELLED') notifier.notify({ level: 'error', message: toUserMessage(error) });
      }
      await refresh();
    };

    async function refresh() {
      const saved = await location.load();
      const state = access.state();
      info.replaceChildren(
        h('p', { 'data-role': 'location-state' }, `État : ${syncLabel(state, engine.state())}`),
        saved
          ? h(
              'dl',
              { class: 'facts' },
              h('dt', {}, 'Dossier'),
              h('dd', { 'data-role': 'folder-name' }, saved.displayPath),
              h('dt', {}, 'Sélectionné le'),
              h('dd', {}, new Date(saved.selectedAt).toLocaleString('fr-FR')),
              h('dt', {}, 'Dernière synchronisation'),
              h(
                'dd',
                {},
                `${STATUS[saved.lastSync.status] ?? saved.lastSync.status}${saved.lastSync.at ? ` (${new Date(saved.lastSync.at).toLocaleString('fr-FR')})` : ''}`,
              ),
              h('dt', {}, 'Empreinte de configuration'),
              h('dd', {}, h('code', {}, saved.configHash.slice(0, 19))),
            )
          : h('p', {}, 'Aucun dossier n’est configuré sur ce poste.'),
        h(
          'div',
          { class: 'row-actions' },
          saved && state !== 'ready'
            ? button({
                label: state === 'permission-needed' ? 'Réactiver l’accès' : 'Connecter OneDrive',
                variant: 'primary',
                icon: 'nuage',
                onClick: () => (state === 'permission-needed' ? run(() => access.reactivate(), 'Accès rétabli.')() : onShowConsent()),
                attrs: { 'data-action': 'connect' },
              })
            : null,
          state === 'ready'
            ? button({
                label: 'Tester la lecture et l’écriture',
                onClick: run(() => access.testAccess(), 'Lecture et écriture : OK.'),
                attrs: { 'data-action': 'test-access' },
              })
            : null,
          state === 'ready'
            ? button({
                label: 'Initialiser les fichiers manquants',
                onClick: run(
                  () => access.initializeMissing(),
                  (r) => (r.created.length ? `${r.created.length} fichier(s) créé(s).` : 'Aucun fichier manquant.'),
                ),
                attrs: { 'data-action': 'init-files' },
              })
            : null,
          state === 'ready'
            ? button({
                label: 'Déconnecter',
                onClick: run(() => access.disconnect(), 'Dossier déconnecté.'),
                attrs: { 'data-action': 'disconnect' },
              })
            : null,
          saved
            ? button({
                label: 'Oublier ce dossier',
                variant: 'danger',
                onClick: run(() => access.disconnect({ forget: true }), 'Référence du dossier supprimée.'),
                attrs: { 'data-action': 'forget' },
              })
            : null,
          button({ label: 'File d’attente et conflits', icon: 'taches', onClick: onShowDetails, attrs: { 'data-action': 'show-queue' } }),
        ),
      );
    }

    root.append(
      card({ title: 'Emplacement actuel', children: [info] }),
      card({
        title: 'Choisir le dossier OneDrive',
        children: [
          oneDriveFolderPicker({
            supported: supportedNow,
            onPick: async (options) => {
              await access.selectFolder(options);
              notifier.notify({ level: 'success', message: 'Dossier OneDrive configuré et initialisé.' });
              await refresh();
            },
          }),
        ],
      }),
      alert({
        level: 'info',
        message:
          'La référence du dossier est propre à chaque navigateur : sur chaque poste, un Administrateur doit choisir le dossier une fois. Les droits d’accès réels restent ceux de OneDrive et du système.',
      }),
      alert({ level: 'warning', title: 'Sécurité : les droits OneDrive font foi', message: ROLES_LIMIT_NOTICE }),
    );
    // Se désabonne dès que la page est retirée du DOM (changement de route).
    const offs = [];
    const live = () => {
      if (root.isConnected) refresh();
      else offs.forEach((off) => off());
    };
    offs.push(access.onChange(live), engine.onChange(live));
    refresh();
    return root;
  };
}
