/**
 * Seule couche de lecture/écriture des fichiers JSON de données (jamais depuis les modules métier).
 * - lecture avec copie locale (données utilisables même si le dossier est momentanément inaccessible) ;
 * - écriture complète en une opération, SANS écraser une version distante différente de la base :
 *   comparaison d'empreintes avant écriture, relecture de contrôle après écriture ;
 * - initialisation des fichiers manquants (un fichier illisible n'est jamais écrasé) ;
 * - détection des copies de conflit créées par OneDrive.
 */
import { AppError } from '../core/errors.js';
import { newId } from '../core/ids.js';
import { DOMAINS, fileNameOf } from '../data/files.js';
import { migrateEnvelope } from '../data/migrations/index.js';
import { computeContentHash, createEmptyEnvelope, parseEnvelope, sealEnvelope, serializeEnvelope } from '../data/envelope.js';
import { mergeEnvelopes } from './conflict-resolver.js';

const MARKER = '.projetflow-dataset';
const CONFLICTS_DIR = 'conflicts';
const FALLBACK_CODES = new Set(['E_FS_PERMISSION', 'E_FS_UNREADABLE', 'E_FS_LOCKED']);
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const copyPattern = (domain) => new RegExp(`^${escapeRegex(fileNameOf(domain).replace(/\.json$/, ''))}(?:-[^.\\s]+| \\(\\d+\\))\\.json$`);

export function createFileStore({ fs, cache, audit, now = Date.now, actorId = () => null }) {
  let dir = null;
  const need = () => {
    if (!dir) throw new AppError('E_FS_NOT_CONNECTED', 'Aucun dossier OneDrive n’est connecté.');
    return dir;
  };
  async function log(action, objectId, extra = {}) {
    try {
      await audit?.record({ action, actorId: actorId(), objectType: 'file', objectId, ...extra });
    } catch {
      /* la journalisation ne doit jamais bloquer l'accès aux données */
    }
  }

  async function readRaw(domain) {
    const { text, lastModified } = await fs.readFile(need(), fileNameOf(domain));
    const original = parseEnvelope(text);
    const originalHash = await computeContentHash(original);
    // Migration en mémoire (le fichier n'est réécrit en version cible qu'à la prochaine écriture) ; l'intégrité
    // se juge sur le fichier tel qu'il est sur le disque.
    const envelope = migrateEnvelope(domain, original);
    const hash = envelope === original ? originalHash : await computeContentHash(envelope);
    return { envelope, hash, lastModified, integrity: original.contentHash === originalHash };
  }
  const remember = (domain, { envelope, hash, lastModified }) =>
    cache.set(domain, { domain, envelope, hash, lastModified, cachedAt: new Date(now()).toISOString() });

  async function commit(domain, envelope, { base, proposed, status }) {
    const name = fileNameOf(domain);
    await fs.writeFile(need(), name, serializeEnvelope(envelope));
    const expected = await computeContentHash(envelope);
    const after = await readRaw(domain); // relecture de contrôle
    if (after.hash !== expected) {
      const { conflicts } = mergeEnvelopes(base, proposed, after.envelope);
      await log('onedrive.conflict.detected', name, { reason: 'modification concurrente pendant l’enregistrement' });
      return { status: 'conflict', reason: 'verify', conflict: { domain, base, mine: proposed, theirs: after.envelope, conflicts } };
    }
    await remember(domain, after);
    await log('onedrive.write', name, { newValue: { revision: envelope.revision, status } });
    return { status, envelope };
  }

  return {
    attach(handle) {
      dir = handle;
    },
    detach() {
      dir = null;
    },
    isAttached: () => dir !== null,
    getCached: (domain) => cache.get(domain),

    /** Crée les fichiers manquants. Un fichier existant mais illisible est signalé, jamais modifié. */
    async ensureFiles() {
      const root = need();
      const created = [];
      const corrupt = [];
      let existing = 0;
      for (const domain of DOMAINS) {
        const name = fileNameOf(domain);
        try {
          const { text, lastModified } = await fs.readFile(root, name);
          const envelope = parseEnvelope(text);
          await remember(domain, { envelope, hash: await computeContentHash(envelope), lastModified });
          existing += 1;
        } catch (error) {
          if (error.code === 'E_FS_NOT_FOUND') {
            const envelope = await sealEnvelope(createEmptyEnvelope(domain, { now: now() }), { now: now(), updatedBy: actorId() });
            const { lastModified } = await fs.writeFile(root, name, serializeEnvelope(envelope));
            await remember(domain, { envelope, hash: await computeContentHash(envelope), lastModified });
            created.push(name);
          } else if (error.code === 'E_DATA_CORRUPT') {
            corrupt.push(name);
            await log('onedrive.error', name, { reason: 'fichier illisible : non modifié' });
          } else {
            throw error;
          }
        }
      }
      try {
        await fs.stat(root, MARKER);
      } catch (error) {
        if (error.code !== 'E_FS_NOT_FOUND') throw error;
        await fs.writeFile(
          root,
          MARKER,
          `${JSON.stringify({ datasetId: newId('dst', { now: now() }), app: 'ProjetFlow', schemaVersion: 1, createdAt: new Date(now()).toISOString() }, null, 2)}\n`,
        );
      }
      if (created.length) await log('onedrive.init', 'dossier', { newValue: { created } });
      return { created, existing, corrupt };
    },

    /** Lecture ; si le dossier est inaccessible, retourne la dernière copie locale (fromCache). */
    async read(domain) {
      try {
        const raw = await readRaw(domain);
        if (!raw.integrity) await log('onedrive.error', fileNameOf(domain), { reason: 'empreinte déclarée incohérente' });
        await remember(domain, raw);
        return { ...raw, fromCache: false };
      } catch (error) {
        const cached = FALLBACK_CODES.has(error.code) ? await cache.get(domain) : undefined;
        if (!cached) throw error;
        return {
          envelope: cached.envelope,
          hash: cached.hash,
          lastModified: cached.lastModified,
          integrity: true,
          fromCache: true,
          reason: error.code,
        };
      }
    },

    /**
     * @param {string} domain
     * @param {{ base: object|null, proposed: object }} change `proposed` est déjà scellé
     * @returns {Promise<{ status: 'written'|'merged'|'unchanged'|'conflict', envelope?: object, conflict?: object, reason?: string }>}
     */
    async write(domain, { base, proposed }) {
      const name = fileNameOf(domain);
      let current = null;
      try {
        current = await readRaw(domain);
      } catch (error) {
        if (error.code !== 'E_FS_NOT_FOUND') throw error;
      }
      const baseHash = base ? await computeContentHash(base) : null;

      if (!current) {
        if (base) {
          await log('onedrive.conflict.detected', name, { reason: 'fichier distant supprimé' });
          return {
            status: 'conflict',
            reason: 'missing',
            conflict: {
              domain,
              base,
              mine: proposed,
              theirs: null,
              conflicts: [{ path: domain, kind: 'delete-modify', base, mine: proposed, theirs: undefined }],
            },
          };
        }
        return commit(domain, proposed, { base, proposed, status: 'written' });
      }
      if (current.hash === (await computeContentHash(proposed))) {
        await remember(domain, current);
        return { status: 'unchanged', envelope: current.envelope };
      }
      if (current.hash === baseHash) return commit(domain, proposed, { base, proposed, status: 'written' });

      await log('onedrive.conflict.detected', name, { reason: 'version distante différente de la base' });
      const { merged, conflicts } = mergeEnvelopes(base, proposed, current.envelope);
      if (!merged)
        return { status: 'conflict', reason: 'diverged', conflict: { domain, base, mine: proposed, theirs: current.envelope, conflicts } };
      const sealed = await sealEnvelope(merged, { now: now(), updatedBy: actorId() });
      const result = await commit(domain, sealed, { base: current.envelope, proposed: sealed, status: 'merged' });
      if (result.status === 'merged')
        await log('onedrive.conflict.resolved', name, { reason: 'fusion automatique', newValue: { revision: sealed.revision } });
      return result;
    },

    /** Compare le fichier à la copie locale (changement externe ?) et la met à jour. */
    async checkExternal(domain) {
      const cached = await cache.get(domain);
      if (!cached) return { changed: false };
      try {
        const raw = await readRaw(domain);
        if (raw.hash === cached.hash) return { changed: false };
        await remember(domain, raw);
        return { changed: true };
      } catch {
        return { changed: false };
      }
    },

    /** Copies de conflit créées par OneDrive (« projects-NOMDEPC.json », « projects (1).json »). */
    async scanConflictCopies() {
      const files = await fs.listFiles(need());
      return DOMAINS.flatMap((domain) =>
        files.filter((f) => copyPattern(domain).test(f.name)).map((f) => ({ domain, name: f.name, lastModified: f.lastModified })),
      );
    },
    async listConflictCopies(domain) {
      return (await this.scanConflictCopies()).filter((c) => c.domain === domain);
    },
    async readCopy(name) {
      return parseEnvelope((await fs.readFile(need(), name)).text);
    },
    /** Déplace la copie dans « conflicts/ » : jamais supprimée. */
    async archiveCopy(name) {
      const root = need();
      const { text } = await fs.readFile(root, name);
      const folder = await fs.ensureSubdirectory(root, CONFLICTS_DIR, { create: true });
      await fs.writeFile(folder, name, text);
      await fs.removeFile(root, name);
    },
  };
}
