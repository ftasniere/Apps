/**
 * Moteur de synchronisation local : écritures durables-d'abord (file persistée), rejeu après perte
 * d'accès, détection des changements externes et des copies de conflit OneDrive, résolution explicite.
 * Limite assumée : le navigateur ne peut pas savoir si le client OneDrive a envoyé les fichiers ;
 * l'état décrit uniquement l'accès au dossier local.
 */
import { AppError } from '../core/errors.js';
import { newId } from '../core/ids.js';
import { DOMAINS, fileNameOf } from '../data/files.js';
import { sealEnvelope } from '../data/envelope.js';
import { mergeEnvelopes } from './conflict-resolver.js';

export function createSyncEngine({
  fileStore,
  queue,
  location,
  archive,
  audit,
  now = Date.now,
  actorId = () => null,
  pollMs = 30_000,
  /** Attentes (ms) entre les reprises en arrière-plan après une écriture mise en file par un fichier verrouillé ou illisible. */
  retryDelaysMs = [1000, 3000, 10_000],
  win = globalThis,
}) {
  const flags = { permission: false, offline: false, readOnly: false, syncing: false, lastError: null, lastSyncAt: null };
  let pending = 0;
  /** Fichiers illisibles dont on affiche la dernière copie saine : suivis PAR fichier (une lecture réussie d'un autre fichier ne les efface pas). */
  const degraded = new Map();
  /** Fichiers affichés depuis la copie locale (hors ligne, autorisation retirée…) : l'état n'est effacé que lorsqu'ils se relisent. */
  const fallbacks = new Map();
  let queueConflicts = [];
  let copyConflicts = [];
  let chain = Promise.resolve();
  let timer = null;
  let retryTimer = null;
  let started = false;
  const listeners = new Set();
  const remoteListeners = new Set();

  const serial = (task) => {
    const run = chain.then(task);
    chain = run.catch(() => {});
    return run;
  };

  function status() {
    if (!fileStore.isAttached()) return 'disconnected';
    if (flags.readOnly) return 'readonly';
    if (queueConflicts.length + copyConflicts.length > 0) return 'conflict';
    if (flags.permission) return 'permission';
    if (flags.offline) return 'offline';
    if (flags.syncing) return 'syncing';
    if (flags.lastError) return 'error';
    return 'synced';
  }
  const state = () => ({
    status: status(),
    pending,
    conflicts: queueConflicts.length + copyConflicts.length,
    lastSyncAt: flags.lastSyncAt,
    lastError: flags.lastError,
    readOnly: flags.readOnly,
  });
  const emit = () => {
    const snapshot = state();
    for (const listener of [...listeners]) listener(snapshot);
  };

  async function log(action, domain, extra = {}) {
    try {
      await audit?.record({ action, actorId: actorId(), objectType: 'file', objectId: domain ? fileNameOf(domain) : 'dossier', ...extra });
    } catch {
      /* ne jamais bloquer l'accès aux données */
    }
  }

  const toConflict = (entry) => ({
    id: entry.id,
    type: 'queue',
    domain: entry.domain,
    reason: entry.conflict?.reason,
    conflicts: entry.conflict?.conflicts ?? [],
    enqueuedAt: entry.enqueuedAt,
  });

  async function refreshCounts() {
    const entries = await queue.list();
    pending = entries.filter((e) => e.status === 'pending').length;
    queueConflicts = entries.filter((e) => e.status === 'conflict').map(toConflict);
  }

  async function noteFailure(error, domain) {
    flags.lastError = { code: error.code, message: error.userMessage ?? error.message };
    if (error.code === 'E_DATA_CORRUPT' && domain) degraded.set(domain, flags.lastError);
    if (error.code === 'E_FS_PERMISSION') flags.permission = true;
    if (error.code === 'E_FS_READONLY') flags.readOnly = true;
    if (error.code === 'E_FS_LOCKED' || error.code === 'E_FS_UNREADABLE') flags.offline = true;
    await log('onedrive.error', domain, { reason: error.code });
    await location?.recordSync({ status: 'error', code: error.code }).catch(() => {});
  }
  const clearTransient = () => {
    if (fallbacks.size) {
      flags.lastError = degraded.size ? [...degraded.values()][0] : flags.lastError;
      return; // un autre fichier est encore affiché depuis la copie locale : ne pas annoncer « À jour »
    }
    flags.permission = false;
    flags.offline = false;
    flags.lastError = degraded.size ? [...degraded.values()][0] : null;
  };
  const asAppError = (error) =>
    error instanceof AppError ? error : new AppError('E_FS_UNKNOWN', 'Erreur d’accès au dossier OneDrive.', { cause: error });

  async function readThrough(domain) {
    const queued = await queue.list();
    const hasPending = queued.some((e) => e.status === 'pending');
    const entry = queued.find((e) => e.domain === domain);
    if (entry) return { envelope: entry.proposed, fromCache: true, local: true, entry };
    try {
      const result = await fileStore.read(domain);
      // Seuls les fichiers verrouillés ou illisibles (propres à un fichier) sont suivis : une autorisation retirée concerne tout le dossier.
      if (result.fromCache && RETRYABLE.has(result.reason)) fallbacks.set(domain, result.reason);
      if (result.fromCache)
        await noteFailure(
          new AppError(
            result.reason,
            result.reason === 'E_DATA_CORRUPT'
              ? `${result.message} Dernière copie saine affichée.`
              : 'Données affichées depuis la copie locale.',
          ),
          domain,
        );
      else {
        degraded.delete(domain);
        fallbacks.delete(domain);
        // Lire un fichier ne prouve pas que les écritures en attente passeront : tant qu'une écriture attend,
        // l'état « hors ligne / autorisation requise » est conservé (jamais « À jour » avec des données en attente). Une entrée en
        // conflit n'est pas « en attente d'écriture » : elle ne doit pas figer l'état (elle a sa propre mention).
        if (!hasPending) clearTransient();
      }
      emit();
      return { envelope: result.envelope, fromCache: result.fromCache, local: false, hash: result.hash };
    } catch (raw) {
      await noteFailure(asAppError(raw), domain);
      emit();
      throw raw;
    }
  }

  /** `given` : entrées à rejouer connues de l'appelant (évite de relire — donc de cloner — de gros fichiers dans la file). */
  async function flushInternal({ only, given } = {}) {
    const entries = given ?? (await queue.list()).filter((e) => e.status === 'pending' && (!only || e.domain === only));
    const byDomain = {};
    let written = 0;
    if (!entries.length) return { written, remaining: pending, conflicts: queueConflicts.length, byDomain };
    flags.syncing = true;
    emit();
    for (const entry of entries) {
      try {
        const result = await fileStore.write(entry.domain, { base: entry.base, baseHash: entry.baseHash, proposed: entry.proposed });
        if (result.status === 'conflict') {
          const { reason, conflict } = result;
          await queue.update(entry.id, {
            status: 'conflict',
            conflict: { reason, base: conflict.base, mine: conflict.mine, theirs: conflict.theirs, conflicts: conflict.conflicts },
          });
          byDomain[entry.domain] = { status: 'conflict' };
          continue;
        }
        await queue.remove(entry.id);
        if (result.status !== 'unchanged') written += 1;
        degraded.delete(entry.domain);
        clearTransient();
        flags.readOnly = false;
        flags.lastSyncAt = new Date(now()).toISOString();
        await location?.recordSync({ status: 'ok' }).catch(() => {});
        if (entry.attempts > 0) await log('onedrive.queue.replay', entry.domain, { newValue: { status: result.status } });
        byDomain[entry.domain] = { status: result.status, envelope: result.envelope };
      } catch (raw) {
        const error = asAppError(raw);
        await noteFailure(error, entry.domain);
        if (error.code === 'E_FS_READONLY') {
          await queue.remove(entry.id); // inécrivable : ne pas retenter indéfiniment
          byDomain[entry.domain] = { status: 'rejected', error };
          break;
        }
        await queue.update(entry.id, {
          attempts: entry.attempts + 1,
          lastError: { code: error.code, message: error.userMessage ?? error.message },
        });
        byDomain[entry.domain] = { status: 'queued', reason: error.code };
        if (error.code !== 'E_DATA_CORRUPT') break;
      }
    }
    flags.syncing = false;
    await refreshCounts();
    emit();
    return { written, remaining: pending, conflicts: queueConflicts.length, byDomain };
  }

  async function detectCopies() {
    const found = await fileStore.scanConflictCopies();
    const next = [];
    for (const copy of found) {
      const id = `copy:${copy.name}`;
      const known = copyConflicts.find((c) => c.id === id && c.lastModified === copy.lastModified);
      if (known) {
        next.push(known);
        continue;
      }
      try {
        const base = (await fileStore.getCached(copy.domain))?.envelope ?? null;
        const [theirs, main] = [await fileStore.readCopy(copy.name), (await fileStore.read(copy.domain)).envelope];
        const { conflicts } = mergeEnvelopes(base, main, theirs);
        next.push({ id, type: 'copy', domain: copy.domain, name: copy.name, lastModified: copy.lastModified, base, conflicts });
        await log('onedrive.conflict.detected', copy.domain, { reason: `copie de conflit OneDrive : ${copy.name}` });
      } catch (error) {
        await log('onedrive.error', copy.domain, { reason: `copie de conflit illisible : ${copy.name}` });
        void error;
      }
    }
    return next;
  }

  async function discard(kind, record) {
    await archive.set(newId('cfl', { now: now() }), { kind, at: new Date(now()).toISOString(), ...record });
  }

  /** Relit les fichiers affichés depuis la copie locale : l'état « hors ligne » disparaît dès qu'ils sont de nouveau lisibles. */
  async function recheckFallbacks() {
    for (const domain of [...fallbacks.keys()]) await readThrough(domain).catch(() => {});
  }
  const RETRYABLE = new Set(['E_FS_LOCKED', 'E_FS_UNREADABLE']);
  /** Reprises en arrière-plan (attente progressive) tant qu'une écriture attend à cause d'un fichier verrouillé ou illisible. */
  function scheduleRetry(step = 0) {
    if (retryTimer || step >= retryDelaysMs.length) return;
    retryTimer = setTimeout(async () => {
      retryTimer = null;
      let again;
      try {
        const summary = await engine.flush();
        again = summary.remaining > 0 && RETRYABLE.has(flags.lastError?.code);
      } catch {
        again = true;
      }
      if (again) scheduleRetry(step + 1);
    }, retryDelaysMs[step]);
    retryTimer.unref?.();
  }

  const engine = {
    state,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onRemoteChange(listener) {
      remoteListeners.add(listener);
      return () => remoteListeners.delete(listener);
    },
    /** Recalcule l'état (ex. après connexion/déconnexion du dossier) et prévient les abonnés. */
    notify: () =>
      serial(async () => {
        await refreshCounts();
        emit();
      }),
    queueEntries: () => queue.list(),
    conflicts: () => [...queueConflicts, ...copyConflicts],

    read: async (domain) => {
      // Lecture demandée par l'interface : un seul essai, repli immédiat sur la copie locale (la reprise se fait en arrière-plan).
      const { entry: _entry, ...result } = await fileStore.withAttempts(1, () => readThrough(domain));
      return result;
    },

    /** Lecture-modification-écriture : `mutator(brouillon)` s'applique sur la version la plus récente connue. */
    update: (domain, mutator) =>
      serial(async () => {
        // Action de l'interface : un seul essai par opération de fichier. Un dossier verrouillé ou hors ligne met l'écriture en
        // file TOUT DE SUITE (durable) ; la reprise se fait en arrière-plan (scheduleRetry), pas pendant l'attente de l'utilisateur.
        const read = await fileStore.withAttempts(1, () => readThrough(domain));
        const base = read.entry ? read.entry.base : read.envelope;
        const baseHash = read.entry ? read.entry.baseHash : read.hash;
        const draft = structuredClone(read.envelope);
        const returned = await mutator(draft);
        // Le mutateur modifie le brouillon ; il peut aussi retourner un objet de remplacement (toute autre valeur est ignorée).
        const next = returned && typeof returned === 'object' && !Array.isArray(returned) ? returned : draft;
        const proposed = await sealEnvelope(next, { now: now(), updatedBy: actorId() });
        const entry = await queue.enqueue({ domain, base, baseHash, proposed });
        pending = Math.max(pending, 1); // estimation immédiate ; recomptée exactement à la fin de l'écriture
        emit();
        const { byDomain } = await fileStore.withAttempts(1, () => flushInternal({ only: domain, given: [entry] }));
        const outcome = byDomain[domain] ?? { status: 'queued' };
        if (outcome.error) throw outcome.error;
        if (outcome.status === 'queued' && RETRYABLE.has(outcome.reason)) scheduleRetry();
        return outcome;
      }),

    flush: () =>
      serial(async () => {
        const { byDomain: _byDomain, ...summary } = await flushInternal();
        await recheckFallbacks();
        summary.remaining = pending;
        return summary;
      }),

    refresh: () =>
      serial(async () => {
        if (!fileStore.isAttached()) return;
        await refreshCounts();
        if (pending > 0) await flushInternal();
        await recheckFallbacks();
        const queued = new Set((await queue.list()).map((e) => e.domain));
        for (const domain of DOMAINS) {
          const { changed } = await fileStore.checkExternal(domain);
          if (changed && !queued.has(domain)) for (const listener of [...remoteListeners]) listener(domain);
        }
        try {
          copyConflicts = await detectCopies();
        } catch {
          /* dossier momentanément illisible : on garde l'état précédent */
        }
        emit();
      }),

    /** Résout un conflit de file d'attente. `choices` : { chemin | '*': 'mine' | 'theirs' }. */
    resolveConflict: (id, choices = {}) =>
      serial(async () => {
        const entry = await queue.get(id);
        if (!entry || entry.status !== 'conflict') throw new AppError('E_NOT_FOUND', 'Conflit introuvable.');
        const { base, mine, theirs } = entry.conflict;
        const { merged, conflicts } = mergeEnvelopes(base, mine, theirs ?? { ...mine, tasks: undefined }, { choices });
        if (!merged) throw new AppError('E_CONFLICT_UNRESOLVED', 'Des conflits restent à résoudre.', { details: { conflicts } });
        await discard('conflict', { domain: entry.domain, base, mine, theirs, choices, resolvedBy: actorId() });
        const sealed = await sealEnvelope(merged, { now: now(), updatedBy: actorId() });
        const result = await fileStore.write(entry.domain, { base: theirs, proposed: sealed });
        if (result.status === 'conflict') {
          await queue.update(id, {
            conflict: {
              reason: result.reason,
              base: result.conflict.base,
              mine: result.conflict.mine,
              theirs: result.conflict.theirs,
              conflicts: result.conflict.conflicts,
            },
          });
          await refreshCounts();
          emit();
          throw new AppError('E_CONFLICT_STALE', 'Le fichier a encore changé : réexaminez le conflit.');
        }
        await queue.remove(id);
        clearTransient();
        flags.lastSyncAt = new Date(now()).toISOString();
        await location?.recordSync({ status: 'ok' }).catch(() => {});
        await log('onedrive.conflict.resolved', entry.domain, {
          reason: 'résolution manuelle',
          newValue: { choices: Object.keys(choices).length },
        });
        await refreshCounts();
        emit();
        return { status: result.status };
      }),

    /** Résout une copie de conflit OneDrive : fusion dans le fichier principal, copie archivée dans « conflicts/ ». */
    resolveCopy: (domain, name, choices = {}) =>
      serial(async () => {
        const entry = copyConflicts.find((c) => c.domain === domain && c.name === name);
        if (!entry) throw new AppError('E_NOT_FOUND', 'Copie de conflit introuvable.');
        const [theirs, main] = [await fileStore.readCopy(name), (await fileStore.read(domain)).envelope];
        const { merged, conflicts } = mergeEnvelopes(entry.base, main, theirs, { choices });
        if (!merged) throw new AppError('E_CONFLICT_UNRESOLVED', 'Des conflits restent à résoudre.', { details: { conflicts } });
        await discard('copy', { domain, name, base: entry.base, main, copy: theirs, choices, resolvedBy: actorId() });
        const sealed = await sealEnvelope(merged, { now: now(), updatedBy: actorId() });
        const result = await fileStore.write(domain, { base: main, proposed: sealed });
        if (result.status === 'conflict') throw new AppError('E_CONFLICT_STALE', 'Le fichier a encore changé : réexaminez le conflit.');
        await fileStore.archiveCopy(name);
        copyConflicts = copyConflicts.filter((c) => c.id !== entry.id);
        clearTransient();
        await log('onedrive.conflict.resolved', domain, { reason: `copie de conflit fusionnée : ${name}` });
        emit();
        return { status: result.status };
      }),

    start() {
      if (started) return;
      started = true;
      win.addEventListener?.('online', onOnline);
      if (pollMs > 0) {
        timer = setInterval(() => engine.refresh().catch(() => {}), pollMs);
        timer.unref?.();
      }
    },
    stop() {
      started = false;
      win.removeEventListener?.('online', onOnline);
      clearInterval(timer);
      clearTimeout(retryTimer);
      retryTimer = null;
    },
  };

  const onOnline = () => engine.flush().catch(() => {});
  return engine;
}
