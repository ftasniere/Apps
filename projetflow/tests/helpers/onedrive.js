import { IDBFactory } from 'fake-indexeddb';
import { openLocalDb, localStores } from '../../src/core/idb.js';
import { createAuditLog, createMemoryAuditSink } from '../../src/security/audit.js';
import { createOneDrive } from '../../src/onedrive/index.js';
import { AppError } from '../../src/core/errors.js';
import { createMockFs } from './fs-mock.js';
import { makeClock } from './security.js';

export const noSleep = async () => {};

/** Environnement OneDrive complet sur faux système de fichiers. */
export async function makeOneDriveEnv({
  factory = new IDBFactory(),
  clock = makeClock(),
  mockFs = createMockFs(),
  role = 'admin',
  sessionStore = new Map(),
  pollMs = 0,
  retryDelaysMs = [], // pas de reprise en arrière-plan par défaut : tests déterministes
} = {}) {
  const now = () => clock.t;
  const db = await openLocalDb(factory);
  const kvs = localStores(db);
  const sink = createMemoryAuditSink();
  const audit = createAuditLog({ sink, now });
  const sleeps = [];
  const identity = { role };
  const authorize = (permission) => {
    if (permission === 'onedrive.select-folder' && identity.role !== 'admin')
      throw new AppError('E_FORBIDDEN', 'Action non autorisée pour votre profil.');
  };
  const storage = {
    getItem: (k) => sessionStore.get(k) ?? null,
    setItem: (k, v) => sessionStore.set(k, String(v)),
    removeItem: (k) => sessionStore.delete(k),
  };
  const onedrive = createOneDrive({
    kvs,
    audit,
    now,
    authorize,
    actorId: () => 'usr_TEST',
    fsApi: {
      showDirectoryPicker: async () => {
        throw new DOMException('non configuré', 'AbortError');
      },
    },
    reviveHandle: mockFs.reviveHandle,
    sleep: async (ms) => sleeps.push(ms),
    random: () => 0,
    sessionStorage: storage,
    pollMs,
    retryDelaysMs,
  });
  return {
    factory,
    clock,
    now,
    kvs,
    sink,
    audit,
    mockFs,
    onedrive,
    sleeps,
    identity,
    sessionStore,
    actions: () => sink.list().map((e) => e.action),
  };
}

/** Raccourci : dossier monté, fichiers initialisés, prêt à l'emploi. */
export async function readyEnv(options = {}) {
  const env = await makeOneDriveEnv(options);
  const root = env.mockFs.createRoot('ProjetFlow');
  env.mockFs.setPermission(root, 'granted');
  env.onedrive.setPicker(env.mockFs.pickerReturning(root));
  await env.onedrive.access.selectFolder();
  return { ...env, root };
}
