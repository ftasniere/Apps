/**
 * Stockage local (IndexedDB) : session, préférences, compteurs de verrouillage,
 * file d'audit locale et comptes PROVISOIRES (voir security/account-store.js).
 * Si IndexedDB est indisponible, `kv()` retombe sur une mémoire volatile.
 */
export const STORE = Object.freeze({
  session: 'session',
  preferences: 'preferences',
  lockouts: 'lockouts',
  accounts: 'accounts',
  auditOutbox: 'audit-outbox',
  // Intégration OneDrive : référence du dossier, file d'écritures, copie locale, archive de conflits.
  onedrive: 'onedrive',
  writeQueue: 'write-queue',
  fileCache: 'file-cache',
  conflictArchive: 'conflict-archive',
});

const DB_NAME = 'projetflow-local';
const DB_VERSION = 2; // v2 : magasins OneDrive (création idempotente dans onupgradeneeded)

/** @returns {Promise<IDBDatabase>} */
export function openLocalDb(factory = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!factory) {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of Object.values(STORE)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Magasin clé/valeur asynchrone sur un object store.
 * @param {IDBDatabase | null | Promise<IDBDatabase | null>} dbOrPromise `null` ⇒ mémoire volatile
 */
export function kv(dbOrPromise, storeName) {
  const memory = new Map();

  async function run(mode, action) {
    const db = await dbOrPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      let result;
      const request = action(tx.objectStore(storeName));
      request.onsuccess = () => {
        result = request.result;
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  const sortedKeys = () => [...memory.keys()].sort();

  return {
    async get(key) {
      if (!(await dbOrPromise)) return memory.get(key);
      return run('readonly', (s) => s.get(key));
    },
    async set(key, value) {
      if (!(await dbOrPromise)) {
        memory.set(key, structuredClone(value));
        return;
      }
      await run('readwrite', (s) => s.put(value, key));
    },
    async delete(key) {
      if (!(await dbOrPromise)) {
        memory.delete(key);
        return;
      }
      await run('readwrite', (s) => s.delete(key));
    },
    async keys() {
      if (!(await dbOrPromise)) return sortedKeys();
      return run('readonly', (s) => s.getAllKeys());
    },
    async values() {
      if (!(await dbOrPromise)) return sortedKeys().map((k) => memory.get(k));
      return run('readonly', (s) => s.getAll());
    },
  };
}

/** Tous les magasins locaux, indexés par nom logique (voir STORE). */
export const localStores = (dbOrPromise) => Object.fromEntries(Object.entries(STORE).map(([key, name]) => [key, kv(dbOrPromise, name)]));
