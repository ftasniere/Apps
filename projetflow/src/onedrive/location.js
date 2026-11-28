/**
 * Référence du dossier de données, enregistrée dans IndexedDB (jamais de jeton ni de secret).
 * Contenu : poignée du dossier, nom, chemin affiché, horodatage de sélection, version de schéma,
 * empreinte de configuration, statut de dernière synchronisation, décision de consentement.
 * (L'API de fichiers n'expose ni driveId, ni itemId, ni compte Microsoft.)
 */
import { canonicalize, sha256Hex } from '../data/envelope.js';

const KEY = 'current';
const SCHEMA_VERSION = 1;

export function createLocationStore({ kv, now = Date.now, reviveHandle = (handle) => handle }) {
  async function read() {
    return (await kv.get(KEY)) ?? null;
  }
  async function patch(change) {
    const record = await read();
    if (!record) return null;
    const next = { ...record, ...change };
    await kv.set(KEY, next);
    return next;
  }

  return {
    async save({ handle, name, displayPath = name }) {
      const selectedAt = new Date(now()).toISOString();
      const record = {
        handle,
        folderName: name,
        displayPath,
        selectedAt,
        schemaVersion: SCHEMA_VERSION,
        configHash: `sha256:${await sha256Hex(canonicalize({ folderName: name, displayPath, selectedAt, schemaVersion: SCHEMA_VERSION }))}`,
        lastSync: { status: 'never', at: null },
        consent: { decision: 'none', at: null },
      };
      await kv.set(KEY, record);
      return record;
    },
    async load() {
      const record = await read();
      return record ? { ...record, handle: reviveHandle(record.handle) } : null;
    },
    clear: () => kv.delete(KEY),
    recordSync: ({ status, code }) => patch({ lastSync: { status, at: new Date(now()).toISOString(), ...(code ? { code } : {}) } }),
    setConsent: (decision) => patch({ consent: { decision, at: new Date(now()).toISOString() } }),
  };
}
