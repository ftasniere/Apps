/**
 * Consentement et autorisation d'accès au dossier OneDrive synchronisé.
 * Aucune authentification Microsoft ni jeton : l'accès est une permission du navigateur sur le dossier
 * (geste utilisateur requis), complétée par les droits OneDrive/système du poste.
 *
 * États : unsupported | unconfigured | consent-needed | declined | permission-needed | ready
 * Choix de la fenêtre de consentement :
 *   allow    → valable pour la session de l'onglet (indicateur en sessionStorage, sans donnée sensible)
 *   once     → valable pour ce chargement seulement
 *   remember → décision enregistrée dans IndexedDB (plus de fenêtre)
 *   deny     → mode local, aucun accès demandé
 */
import { AppError } from '../core/errors.js';

const SESSION_KEY = 'pf-onedrive-consent';
const CHOICES = ['allow', 'once', 'remember', 'deny'];

export function createOneDriveAccess({ fs, location, fileStore, audit, authorize = () => {}, actorId = () => null, storage = null }) {
  let state = 'unconfigured';
  let handle = null;
  const listeners = new Set();

  const set = (next) => {
    state = next;
    for (const listener of [...listeners]) listener(next);
    return next;
  };
  async function log(action, objectId, extra = {}) {
    try {
      await audit?.record({ action, actorId: actorId(), objectType: 'folder', objectId, ...extra });
    } catch {
      /* ne jamais bloquer */
    }
  }
  const flag = {
    get: () => {
      try {
        return storage?.getItem(SESSION_KEY) === '1';
      } catch {
        return false;
      }
    },
    set: () => {
      try {
        storage?.setItem(SESSION_KEY, '1');
      } catch {
        /* stockage de session indisponible : la fenêtre reviendra au rechargement */
      }
    },
    clear: () => {
      try {
        storage?.removeItem(SESSION_KEY);
      } catch {
        /* sans importance */
      }
    },
  };

  async function connect(name) {
    fileStore.attach(handle);
    await log('onedrive.connect', name ?? handle.name);
    return set('ready');
  }

  async function grantPermission(target) {
    const permission = await fs.requestPermission(target);
    if (permission !== 'granted') {
      await log('onedrive.error', target.name, { reason: 'permission refusée par le navigateur' });
      throw new AppError('E_FS_PERMISSION', 'Le navigateur n’a pas accordé l’accès au dossier OneDrive.');
    }
  }

  return {
    state: () => state,
    handle: () => handle,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** À appeler au démarrage. */
    async restore() {
      if (!fs.isSupported()) return set('unsupported');
      const saved = await location.load();
      if (!saved) return set('unconfigured');
      handle = saved.handle;
      if (saved.consent?.decision !== 'remember' && !flag.get()) return set('consent-needed');
      return (await fs.queryPermission(handle)) === 'granted' ? connect(saved.folderName) : set('permission-needed');
    },

    /** À appeler depuis un clic : `choice` ∈ allow | once | remember | deny. */
    async choose(choice) {
      if (!CHOICES.includes(choice)) throw new AppError('E_VALIDATION', 'Choix de consentement inconnu.');
      if (!handle) throw new AppError('E_FS_NOT_CONNECTED', 'Aucun dossier OneDrive n’est configuré sur ce poste.');
      if (choice === 'deny') {
        await log('onedrive.consent', handle.name, { newValue: { decision: 'deny' } });
        return set('declined');
      }
      await grantPermission(handle); // premier await : le geste de l'utilisateur est encore valide
      if (choice === 'remember') await location.setConsent('remember');
      if (choice === 'allow') flag.set();
      await log('onedrive.consent', handle.name, { newValue: { decision: choice } });
      return connect();
    },

    /** Redonne l'accès (permission du navigateur expirée) : à appeler depuis un clic. */
    async reactivate() {
      if (!handle) throw new AppError('E_FS_NOT_CONNECTED', 'Aucun dossier OneDrive n’est configuré sur ce poste.');
      await grantPermission(handle);
      return connect();
    },

    /** Administrateur : choisit le dossier, teste lecture/écriture, initialise les fichiers, mémorise la référence. */
    async selectFolder({ subfolder } = {}) {
      authorize('onedrive.select-folder');
      const picked = await fs.pickDirectory();
      await grantPermission(picked);
      let target = picked;
      let displayPath = picked.name;
      try {
        if (subfolder) {
          target = await fs.ensureSubdirectory(picked, subfolder, { create: true });
          displayPath = `${picked.name}/${subfolder}`;
        }
        await fs.probe(target);
        fileStore.attach(target);
        await fileStore.ensureFiles();
      } catch (error) {
        fileStore.detach();
        await log('onedrive.error', target.name, { reason: error.code ?? 'erreur' });
        throw error;
      }
      await location.save({ handle: target, name: target.name, displayPath });
      await location.recordSync({ status: 'ok' });
      handle = target;
      flag.set();
      await log('onedrive.folder.select', target.name, { newValue: { displayPath } });
      return connect(target.name);
    },

    /** Test de lecture/écriture sur le dossier connecté. */
    async testAccess() {
      if (!handle) throw new AppError('E_FS_NOT_CONNECTED', 'Aucun dossier OneDrive n’est configuré sur ce poste.');
      return fs.probe(handle);
    },

    /** Administrateur : crée les fichiers de données manquants (jamais d'écrasement). */
    async initializeMissing() {
      authorize('onedrive.select-folder');
      return fileStore.ensureFiles();
    },

    async disconnect({ forget = false } = {}) {
      authorize('onedrive.select-folder');
      fileStore.detach();
      await log('onedrive.disconnect', handle?.name ?? 'dossier', { newValue: { forget } });
      flag.clear();
      if (forget) {
        await location.clear();
        handle = null;
        return set('unconfigured');
      }
      return set('consent-needed');
    },
  };
}
