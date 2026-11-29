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
import { assertShape, computeContentHash, createEmptyEnvelope, parseEnvelope, sealEnvelope, serializeEnvelope } from '../data/envelope.js';
import { mergeEnvelopes } from './conflict-resolver.js';

const MARKER = '.projetflow-dataset';
const CONFLICTS_DIR = 'conflicts';
// Repli sur la dernière copie saine : accès perdu, fichier verrouillé ou fichier temporairement illisible (synchronisation partielle).
const FALLBACK_CODES = new Set(['E_FS_PERMISSION', 'E_FS_UNREADABLE', 'E_FS_LOCKED', 'E_DATA_CORRUPT']);
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const copyPattern = (domain) => new RegExp(`^${escapeRegex(fileNameOf(domain).replace(/\.json$/, ''))}(?:-[^.\\s]+| \\(\\d+\\))\\.json$`);

/** Noms des fichiers de données : jamais pris pour des copies de conflit, même s'ils ressemblent à « domaine-SUFFIXE.json ». */
const DATA_FILE_NAMES = new Set(DOMAINS.map(fileNameOf));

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

  // Compteurs de diagnostic (tests et mesures de performance).
  const stats = { reads: 0, hashes: 0, cacheWrites: 0 };
  /**
   * Cache d'empreinte par fichier : si le texte lu est IDENTIQUE à celui dont l'empreinte est connue (dernière lecture ou
   * dernière écriture), l'empreinte n'est pas recalculée. Comparaison du contenu complet : jamais de donnée périmée.
   */
  const hashCache = new Map();
  const MAX_CACHED_TEXT = 12_000_000;
  const hashOf = async (envelope) => {
    stats.hashes += 1;
    return computeContentHash(envelope);
  };
  const rememberHash = (name, text, hash) => {
    if (text.length <= MAX_CACHED_TEXT) hashCache.set(name, { text, hash });
    else hashCache.delete(name);
  };

  async function readRaw(domain) {
    const name = fileNameOf(domain);
    const { text, lastModified } = await fs.readFile(need(), name);
    stats.reads += 1;
    const original = parseEnvelope(text, name);
    const known = hashCache.get(name);
    const originalHash = known && known.text === text ? known.hash : await hashOf(original);
    rememberHash(name, text, originalHash);
    // Migration en mémoire (le fichier n'est réécrit en version cible qu'à la prochaine écriture) ; l'intégrité
    // se juge sur le fichier tel qu'il est sur le disque.
    assertShape(domain, original); // avant migration : une migration ne doit jamais masquer une structure invalide
    const envelope = migrateEnvelope(domain, original);
    assertShape(domain, envelope);
    const hash = envelope === original ? originalHash : await hashOf(envelope);
    return { envelope, hash, lastModified, integrity: original.contentHash === originalHash, text };
  }
  const remembered = new Map(); // domaine → empreinte de la copie locale déjà enregistrée
  async function remember(domain, { envelope, hash, lastModified }) {
    if (remembered.get(domain) === hash) return; // copie locale déjà à jour : pas de réécriture (coûteuse sur gros fichiers)
    stats.cacheWrites += 1;
    await cache.set(domain, { domain, envelope, hash, lastModified, cachedAt: new Date(now()).toISOString() });
    remembered.set(domain, hash);
  }

  async function commit(domain, envelope, { base, proposed, status }) {
    const name = fileNameOf(domain);
    const written = serializeEnvelope(envelope);
    await fs.writeFile(need(), name, written);
    const expected = envelope.contentHash ?? (await hashOf(envelope)); // l'enveloppe est scellée : empreinte déjà calculée
    const back = await fs.readFile(need(), name);
    if (back.text === written) {
      // Relecture de contrôle identique à ce qui vient d'être écrit : aucune modification concurrente.
      rememberHash(name, written, expected);
      const verified = { envelope, hash: expected, lastModified: back.lastModified };
      await remember(domain, verified);
      await log('onedrive.write', name, { newValue: { revision: envelope.revision, status } });
      return { status, envelope };
    }
    const after = await readRaw(domain); // contenu différent : analyse complète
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
    /** Compteurs de diagnostic : lectures, empreintes calculées, écritures de la copie locale. */
    metrics: () => ({ ...stats }),
    attach(handle) {
      dir = handle;
    },
    detach() {
      dir = null;
    },
    isAttached: () => dir !== null,
    /** Actions interactives : au plus `attempts` essais par opération de fichier (voir fs-client). */
    withAttempts: (attempts, task) => fs.withAttempts(attempts, task),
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
          message: error.userMessage,
        };
      }
    },

    /**
     * @param {string} domain
     * @param {{ base: object|null, proposed: object }} change `proposed` est déjà scellé
     * @returns {Promise<{ status: 'written'|'merged'|'unchanged'|'conflict', envelope?: object, conflict?: object, reason?: string }>}
     */
    async write(domain, { base, baseHash: knownBaseHash, proposed }) {
      const name = fileNameOf(domain);
      let current = null;
      try {
        current = await readRaw(domain);
      } catch (error) {
        if (error.code !== 'E_FS_NOT_FOUND') throw error;
      }
      const baseHash = base ? (knownBaseHash ?? (await hashOf(base))) : null;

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
      if (current.hash === (proposed.contentHash ?? (await hashOf(proposed)))) {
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
        files
          .filter((f) => !DATA_FILE_NAMES.has(f.name) && copyPattern(domain).test(f.name))
          .map((f) => ({ domain, name: f.name, lastModified: f.lastModified })),
      );
    },
    async listConflictCopies(domain) {
      return (await this.scanConflictCopies()).filter((c) => c.domain === domain);
    },
    async readCopy(name) {
      return parseEnvelope((await fs.readFile(need(), name)).text);
    },
    /**
     * Enregistre un FICHIER (texte ou octets) dans un sous-dossier du dossier de données, sans jamais écraser un fichier existant
     * (suffixe -2, -3…). Réservé aux documents générés : les données métier restent dans les fichiers JSON.
     * @param {string[]} dirs sous-dossiers (noms simples) @param {string} name @param {string|Uint8Array} data
     * @returns {Promise<{ name: string, path: string }>}
     */
    async writeAttachment(dirs, name, data) {
      const simple = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,119}$/;
      if (![...dirs, name].every((part) => simple.test(part) && !part.includes('..')))
        throw new AppError('E_VALIDATION', 'Nom de dossier ou de fichier invalide.');
      let folder = need();
      for (const part of dirs) folder = await fs.ensureSubdirectory(folder, part, { create: true });
      const dot = name.lastIndexOf('.');
      const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
      let candidate = name;
      for (let n = 2; ; n += 1) {
        try {
          await fs.stat(folder, candidate);
        } catch (error) {
          if (error.code === 'E_FS_NOT_FOUND') break;
          throw error;
        }
        candidate = `${stem}-${n}${ext}`;
      }
      await fs.writeFile(folder, candidate, data);
      return { name: candidate, path: [...dirs, candidate].join('/') };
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
