/**
 * Seul module qui appelle l'API de fichiers du navigateur (File System Access) sur le dossier
 * OneDrive synchronisé. Normalise les erreurs en AppError et réessaie (backoff exponentiel avec
 * gigue) les erreurs temporaires : fichier verrouillé par la synchronisation, fichier non téléchargé.
 */
import { AppError } from '../core/errors.js';

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RETRYABLE = new Set(['E_FS_LOCKED', 'E_FS_UNREADABLE']);

const FAILURES = {
  NotAllowedError: ['E_FS_PERMISSION', 'L’accès au dossier OneDrive n’est pas autorisé. Autorisez-le à nouveau.'],
  SecurityError: ['E_FS_PERMISSION', 'L’accès au dossier OneDrive n’est pas autorisé. Autorisez-le à nouveau.'],
  NoModificationAllowedError: ['E_FS_READONLY', 'Le dossier est en lecture seule : enregistrement impossible.'],
  NotFoundError: ['E_FS_NOT_FOUND', 'Fichier ou dossier introuvable.'],
  InvalidStateError: ['E_FS_LOCKED', 'Le fichier est utilisé (synchronisation OneDrive en cours ?). Nouvel essai automatique.'],
  NotReadableError: ['E_FS_UNREADABLE', 'Fichier momentanément illisible (hors ligne ou pas encore téléchargé par OneDrive).'],
  AbortError: ['E_FS_CANCELLED', 'Sélection annulée.'],
};

/** Convertit toute erreur du navigateur en AppError à code stable (équivalents HTTP 401/403/404/409/réseau). */
export function toFsError(error) {
  if (error instanceof AppError && error.code.startsWith('E_FS_')) return error;
  const [code, message] = FAILURES[error?.name] ?? ['E_FS_UNKNOWN', 'Erreur d’accès au dossier OneDrive.'];
  return new AppError(code, message, { cause: error });
}

export function createFsClient({
  api = globalThis,
  sleep = realSleep,
  random = Math.random,
  maxAttempts = 5,
  baseDelayMs = 200,
  maxDelayMs = 5000,
} = {}) {
  let current = api;
  let fastCalls = 0; // nombre d'opérations interactives en cours (voir withAttempts)
  let fastAttempts = 1;

  async function withRetry(operation) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await operation();
      } catch (raw) {
        const error = toFsError(raw);
        if (!RETRYABLE.has(error.code) || attempt >= (fastCalls > 0 ? Math.min(fastAttempts, maxAttempts) : maxAttempts)) throw error;
        const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
        await sleep(delay + random() * delay * 0.25);
      }
    }
  }

  return {
    setApi(next) {
      current = next;
    },
    /**
     * Exécute `task` avec au plus `attempts` essais par opération de fichier (1 = échec immédiat, sans attente).
     * Réservé aux actions interactives : la reprise est alors différée en arrière-plan. Les opérations du moteur étant
     * sérialisées, un seul réglage actif à la fois suffit.
     */
    async withAttempts(attempts, task) {
      // Compteur (et non une valeur à restaurer) : des opérations interactives qui se chevauchent ne laissent jamais le réglage bloqué.
      fastCalls += 1;
      fastAttempts = attempts;
      try {
        return await task();
      } finally {
        fastCalls -= 1;
      }
    },
    isSupported: () => typeof current?.showDirectoryPicker === 'function',

    async pickDirectory() {
      if (!this.isSupported())
        throw new AppError(
          'E_FS_UNSUPPORTED',
          'Ce navigateur ne permet pas l’accès aux dossiers. Utilisez Microsoft Edge ou Google Chrome.',
        );
      try {
        return await current.showDirectoryPicker({ mode: 'readwrite', id: 'projetflow-data' });
      } catch (error) {
        throw toFsError(error);
      }
    },

    async queryPermission(handle, mode = 'readwrite') {
      try {
        return handle.queryPermission ? await handle.queryPermission({ mode }) : 'granted';
      } catch (error) {
        throw toFsError(error);
      }
    },
    /** Doit être appelée depuis un geste de l'utilisateur (clic). */
    async requestPermission(handle, mode = 'readwrite') {
      try {
        return handle.requestPermission ? await handle.requestPermission({ mode }) : 'granted';
      } catch (error) {
        throw toFsError(error);
      }
    },

    readFile: (dir, name) =>
      withRetry(async () => {
        const file = await (await dir.getFileHandle(name)).getFile();
        return { text: await file.text(), lastModified: file.lastModified, size: file.size };
      }),

    /** Écriture en une seule opération : le navigateur remplace le fichier à la fermeture (atomique). */
    writeFile: (dir, name, text) =>
      withRetry(async () => {
        const handle = await dir.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        try {
          await writable.write(text);
          await writable.close();
        } catch (error) {
          await writable.abort?.().catch(() => {});
          throw error;
        }
        const file = await handle.getFile();
        return { lastModified: file.lastModified, size: file.size };
      }),

    stat: (dir, name) =>
      withRetry(async () => {
        const file = await (await dir.getFileHandle(name)).getFile();
        return { lastModified: file.lastModified, size: file.size };
      }),

    listFiles: (dir) =>
      withRetry(async () => {
        const out = [];
        for await (const [name, handle] of dir.entries()) {
          if (handle.kind !== 'file') continue;
          const file = await handle.getFile();
          out.push({ name, lastModified: file.lastModified, size: file.size });
        }
        return out.sort((a, b) => a.name.localeCompare(b.name));
      }),

    removeFile: (dir, name) => withRetry(() => dir.removeEntry(name)),
    ensureSubdirectory: (dir, name, { create = false } = {}) => withRetry(() => dir.getDirectoryHandle(name, { create })),

    /** Test de lecture/écriture : crée, relit puis supprime un fichier sonde. */
    async probe(dir) {
      const name = `.projetflow-probe-${globalThis.crypto.randomUUID()}`;
      const payload = 'projetflow';
      await this.writeFile(dir, name, payload);
      try {
        const { text } = await this.readFile(dir, name);
        if (text !== payload) throw new AppError('E_FS_UNKNOWN', 'Le test de lecture/écriture a échoué : contenu relu différent.');
      } finally {
        await this.removeFile(dir, name).catch(() => {});
      }
      return { ok: true };
    },
  };
}
