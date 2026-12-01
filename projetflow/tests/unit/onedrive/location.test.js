import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeOneDriveEnv } from '../../helpers/onedrive.js';

test('la référence du dossier est enregistrée dans IndexedDB avec ses métadonnées', async () => {
  const env = await makeOneDriveEnv();
  const handle = env.mockFs.createRoot('ProjetFlow');
  const saved = await env.onedrive.location.save({ handle, name: 'ProjetFlow' });
  assert.equal(saved.folderName, 'ProjetFlow');
  assert.equal(saved.displayPath, 'ProjetFlow');
  assert.equal(saved.selectedAt, new Date(env.now()).toISOString());
  assert.equal(saved.schemaVersion, 1);
  assert.match(saved.configHash, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(saved.lastSync, { status: 'never', at: null });

  // « rechargement » : nouvelle base ouverte sur le même IndexedDB
  const again = await makeOneDriveEnv({ factory: env.factory, clock: env.clock, mockFs: env.mockFs });
  const loaded = await again.onedrive.location.load();
  assert.equal(loaded.folderName, 'ProjetFlow');
  assert.equal(loaded.handle.kind, 'directory');
  assert.equal(typeof loaded.handle.getFileHandle, 'function', 'la poignée est réutilisable');
});

test('l’empreinte de configuration change avec le dossier choisi', async () => {
  const env = await makeOneDriveEnv();
  const a = await env.onedrive.location.save({ handle: env.mockFs.createRoot('A'), name: 'A' });
  env.clock.advance(1000);
  const b = await env.onedrive.location.save({ handle: env.mockFs.createRoot('B'), name: 'B' });
  assert.notEqual(a.configHash, b.configHash);
});

test('statut de dernière synchronisation et décision de consentement', async () => {
  const env = await makeOneDriveEnv();
  await env.onedrive.location.save({ handle: env.mockFs.createRoot('A'), name: 'A' });
  await env.onedrive.location.recordSync({ status: 'ok' });
  await env.onedrive.location.setConsent('remember');
  const loaded = await env.onedrive.location.load();
  assert.deepEqual(loaded.lastSync, { status: 'ok', at: new Date(env.now()).toISOString() });
  assert.equal(loaded.consent.decision, 'remember');
});

test('clear oublie la référence ; load sans référence retourne null', async () => {
  const env = await makeOneDriveEnv();
  assert.equal(await env.onedrive.location.load(), null);
  await env.onedrive.location.save({ handle: env.mockFs.createRoot('A'), name: 'A' });
  await env.onedrive.location.clear();
  assert.equal(await env.onedrive.location.load(), null);
});

test('aucun jeton ni secret n’est enregistré', async () => {
  const env = await makeOneDriveEnv();
  await env.onedrive.location.save({ handle: env.mockFs.createRoot('A'), name: 'A' });
  const raw = JSON.stringify(await env.kvs.onedrive.get('current'));
  assert.ok(!/token|secret|password/i.test(raw));
});
