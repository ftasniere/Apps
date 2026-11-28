import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeOneDriveEnv, readyEnv } from '../../helpers/onedrive.js';
import { createMockFs } from '../../helpers/fs-mock.js';

const code = (c) => (e) => e.code === c;

async function configured() {
  const env = await readyEnv();
  env.mockFs.setPermission(env.root, 'prompt'); // nouvelle session du navigateur : permission à redonner
  const reopened = await makeOneDriveEnv({ factory: env.factory, clock: env.clock, mockFs: env.mockFs });
  return { ...reopened, root: env.root };
}

test('navigateur sans API de fichiers : état « unsupported »', async () => {
  const env = await makeOneDriveEnv();
  env.onedrive.setFsApi({});
  assert.equal(await env.onedrive.access.restore(), 'unsupported');
});

test('aucun dossier choisi : état « unconfigured »', async () => {
  const env = await makeOneDriveEnv();
  assert.equal(await env.onedrive.access.restore(), 'unconfigured');
});

test('dossier connu sans décision : la fenêtre de consentement est requise', async () => {
  const env = await configured();
  assert.equal(await env.onedrive.access.restore(), 'consent-needed');
});

test('Refuser : aucune permission demandée, application en mode local, décision auditée', async () => {
  const env = await configured();
  await env.onedrive.access.restore();
  const before = env.mockFs.state.requestCalls;
  assert.equal(await env.onedrive.access.choose('deny'), 'declined');
  assert.equal(env.mockFs.state.requestCalls, before);
  assert.equal(env.onedrive.fileStore.isAttached(), false);
  const entry = env.sink.list().find((e) => e.action === 'onedrive.consent');
  assert.deepEqual(entry.newValue, { decision: 'deny' });
});

test('Autoriser : permission demandée au navigateur, accès prêt, mémorisé pour la session', async () => {
  const env = await configured();
  await env.onedrive.access.restore();
  const before = env.mockFs.state.requestCalls;
  assert.equal(await env.onedrive.access.choose('allow'), 'ready');
  assert.equal(env.mockFs.state.requestCalls, before + 1);
  assert.equal(env.onedrive.fileStore.isAttached(), true);
  assert.ok(env.actions().includes('onedrive.connect'));
  const again = await makeOneDriveEnv({ factory: env.factory, clock: env.clock, mockFs: env.mockFs, sessionStore: env.sessionStore });
  env.mockFs.setPermission(env.root, 'granted');
  assert.equal(await again.onedrive.access.restore(), 'ready', 'même session : pas de nouvelle fenêtre');
});

test('Autoriser une seule fois : accès prêt, mais la fenêtre revient au prochain chargement', async () => {
  const env = await configured();
  await env.onedrive.access.restore();
  assert.equal(await env.onedrive.access.choose('once'), 'ready');
  assert.equal(env.sessionStore.size, 0);
  const again = await makeOneDriveEnv({ factory: env.factory, clock: env.clock, mockFs: env.mockFs, sessionStore: env.sessionStore });
  assert.equal(await again.onedrive.access.restore(), 'consent-needed');
});

test('Mémoriser : décision enregistrée dans IndexedDB ; ensuite plus de fenêtre', async () => {
  const env = await configured();
  await env.onedrive.access.restore();
  assert.equal(await env.onedrive.access.choose('remember'), 'ready');
  assert.equal((await env.onedrive.location.load()).consent.decision, 'remember');
  const again = await makeOneDriveEnv({ factory: env.factory, clock: env.clock, mockFs: env.mockFs });
  env.mockFs.setPermission(env.root, 'prompt');
  assert.equal(await again.onedrive.access.restore(), 'permission-needed', 'la permission navigateur exige un geste utilisateur');
  assert.equal(await again.onedrive.access.reactivate(), 'ready');
  env.mockFs.setPermission(env.root, 'granted');
  const third = await makeOneDriveEnv({ factory: env.factory, clock: env.clock, mockFs: env.mockFs });
  assert.equal(await third.onedrive.access.restore(), 'ready');
});

test('permission refusée par le navigateur : E_FS_PERMISSION, accès non établi', async () => {
  const env = await configured();
  await env.onedrive.access.restore();
  env.mockFs.state.permissionResponse = 'denied';
  await assert.rejects(() => env.onedrive.access.choose('allow'), code('E_FS_PERMISSION'));
  assert.equal(env.onedrive.access.state(), 'consent-needed');
  assert.equal(env.onedrive.fileStore.isAttached(), false);
});

test('seul l’Administrateur sélectionne le dossier (refus Gestionnaire)', async () => {
  const env = await makeOneDriveEnv({ role: 'manager' });
  env.onedrive.setPicker(env.mockFs.pickerReturning(env.mockFs.createRoot()));
  await assert.rejects(() => env.onedrive.access.selectFolder(), code('E_FORBIDDEN'));
  assert.equal(await env.onedrive.location.load(), null);
});

test('sélection : test lecture/écriture, initialisation des fichiers, référence enregistrée, audit', async () => {
  const env = await makeOneDriveEnv();
  const root = env.mockFs.createRoot('ProjetFlow');
  env.onedrive.setPicker(env.mockFs.pickerReturning(root));
  assert.equal(await env.onedrive.access.selectFolder(), 'ready');
  assert.equal(env.mockFs.names(root).filter((n) => n.endsWith('.json')).length, 12);
  assert.ok(env.mockFs.has(root, '.projetflow-dataset'));
  const loaded = await env.onedrive.location.load();
  assert.equal(loaded.folderName, 'ProjetFlow');
  assert.equal(loaded.lastSync.status, 'ok');
  assert.deepEqual(
    env
      .actions()
      .filter((a) => ['onedrive.folder.select', 'onedrive.init', 'onedrive.connect'].includes(a))
      .sort(),
    ['onedrive.connect', 'onedrive.folder.select', 'onedrive.init'],
  );
});

test('sélection avec création d’un sous-dossier de données', async () => {
  const env = await makeOneDriveEnv();
  const root = env.mockFs.createRoot('OneDrive');
  env.onedrive.setPicker(env.mockFs.pickerReturning(root));
  await env.onedrive.access.selectFolder({ subfolder: 'ProjetFlow' });
  assert.deepEqual(env.mockFs.names(root), ['ProjetFlow']);
  assert.equal((await env.onedrive.location.load()).folderName, 'ProjetFlow');
  assert.equal((await env.onedrive.location.load()).displayPath, 'OneDrive/ProjetFlow');
});

test('sélection annulée ou dossier en lecture seule : aucune référence enregistrée', async () => {
  const env = await makeOneDriveEnv();
  env.onedrive.setPicker(env.mockFs.pickerCancelling());
  await assert.rejects(() => env.onedrive.access.selectFolder(), code('E_FS_CANCELLED'));
  const ro = env.mockFs.createRoot('Lecture');
  env.mockFs.setReadOnly(ro, true);
  env.onedrive.setPicker(env.mockFs.pickerReturning(ro));
  await assert.rejects(() => env.onedrive.access.selectFolder(), code('E_FS_READONLY'));
  assert.equal(await env.onedrive.location.load(), null);
  assert.ok(env.actions().includes('onedrive.error'));
});

test('déconnexion : accès détaché, référence conservée ou oubliée', async () => {
  const env = await readyEnv();
  await env.onedrive.access.disconnect();
  assert.equal(env.onedrive.fileStore.isAttached(), false);
  assert.ok(await env.onedrive.location.load());
  await env.onedrive.access.disconnect({ forget: true });
  assert.equal(await env.onedrive.location.load(), null);
  assert.ok(env.actions().includes('onedrive.disconnect'));
});

test('createMockFs : sanity — deux racines indépendantes', () => {
  const m = createMockFs();
  assert.notEqual(m.createRoot().id, m.createRoot().id);
});
