/** Assemblage de la couche OneDrive (dossier synchronisé). Les modules métier n'y accèdent que via les dépôts. */
import { createFsClient } from './fs-client.js';
import { createLocationStore } from './location.js';
import { createFileStore } from './file-store.js';
import { createWriteQueue } from './queue.js';
import { createSyncEngine } from './sync-engine.js';
import { createOneDriveAccess } from './auth.js';

export function createOneDrive({
  kvs,
  audit,
  now = Date.now,
  authorize,
  actorId,
  fsApi = globalThis,
  reviveHandle,
  sleep,
  random,
  sessionStorage = null,
  pollMs = 30_000,
  retryDelaysMs,
  win = globalThis,
}) {
  const fs = createFsClient({ api: fsApi, sleep, random });
  const location = createLocationStore({ kv: kvs.onedrive, now, reviveHandle });
  const fileStore = createFileStore({ fs, cache: kvs.fileCache, audit, now, actorId });
  const queue = createWriteQueue({ kv: kvs.writeQueue, now });
  const engine = createSyncEngine({
    fileStore,
    queue,
    location,
    archive: kvs.conflictArchive,
    audit,
    now,
    actorId,
    pollMs,
    retryDelaysMs,
    win,
  });
  const access = createOneDriveAccess({ fs, location, fileStore, audit, authorize, actorId, storage: sessionStorage });
  access.onChange(() => {
    if (access.state() === 'ready') engine.start();
    else engine.stop();
    engine.notify().catch(() => {});
  });
  return {
    fs,
    location,
    fileStore,
    queue,
    engine,
    access,
    /** Tests : remplace le sélecteur de dossier / l'API de fichiers. */
    setPicker: (showDirectoryPicker) => fs.setApi({ showDirectoryPicker }),
    setFsApi: (api) => fs.setApi(api),
  };
}
