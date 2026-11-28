import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFsClient, toFsError } from '../../../src/onedrive/fs-client.js';
import { createMockFs } from '../../helpers/fs-mock.js';

function setup(options = {}) {
  const mock = createMockFs();
  const root = mock.createRoot();
  const sleeps = [];
  const fs = createFsClient({ api: {}, sleep: async (ms) => sleeps.push(ms), random: () => 0, ...options });
  return { mock, root, fs, sleeps };
}
const code = (c) => (e) => e.code === c;

test('correspondance des erreurs du navigateur (équivalents 401/403/404/409/réseau)', () => {
  const map = {
    NotAllowedError: 'E_FS_PERMISSION',
    SecurityError: 'E_FS_PERMISSION',
    NoModificationAllowedError: 'E_FS_READONLY',
    NotFoundError: 'E_FS_NOT_FOUND',
    InvalidStateError: 'E_FS_LOCKED',
    NotReadableError: 'E_FS_UNREADABLE',
    AbortError: 'E_FS_CANCELLED',
    Autre: 'E_FS_UNKNOWN',
  };
  for (const [name, expected] of Object.entries(map)) assert.equal(toFsError(new DOMException('x', name)).code, expected, name);
  assert.equal(toFsError(new TypeError('boom')).code, 'E_FS_UNKNOWN');
  assert.match(toFsError(new DOMException('x', 'NotAllowedError')).userMessage, /autoris/i);
});

test('lecture et écriture d’un fichier', async () => {
  const { fs, root } = setup();
  const written = await fs.writeFile(root, 'a.json', '{"x":1}');
  const read = await fs.readFile(root, 'a.json');
  assert.equal(read.text, '{"x":1}');
  assert.equal(read.lastModified, written.lastModified);
  assert.equal((await fs.stat(root, 'a.json')).size, 7);
});

test('404 : fichier absent → E_FS_NOT_FOUND, sans retry', async () => {
  const { fs, root, sleeps } = setup();
  await assert.rejects(() => fs.readFile(root, 'absent.json'), code('E_FS_NOT_FOUND'));
  assert.deepEqual(sleeps, []);
});

test('401 : permission perdue → E_FS_PERMISSION, sans retry', async () => {
  const { fs, root, mock, sleeps } = setup();
  mock.setPermission(root, 'prompt');
  await assert.rejects(() => fs.readFile(root, 'a.json'), code('E_FS_PERMISSION'));
  assert.deepEqual(sleeps, []);
});

test('403 : dossier en lecture seule → E_FS_READONLY, sans retry', async () => {
  const { fs, root, mock, sleeps } = setup();
  mock.setFile(root, 'a.json', '{}');
  mock.setReadOnly(root, true);
  assert.equal((await fs.readFile(root, 'a.json')).text, '{}');
  await assert.rejects(() => fs.writeFile(root, 'a.json', '{}'), code('E_FS_READONLY'));
  assert.deepEqual(sleeps, []);
});

test('409 : fichier verrouillé par la synchronisation → retry avec backoff puis succès', async () => {
  const { fs, root, mock, sleeps } = setup();
  mock.fail({ op: 'write', error: 'InvalidStateError', times: 3 });
  await fs.writeFile(root, 'a.json', 'ok');
  assert.equal(mock.getFileText(root, 'a.json'), 'ok');
  assert.deepEqual(sleeps, [200, 400, 800]);
});

test('retries épuisés : erreur finale E_FS_LOCKED après 5 essais, délai plafonné', async () => {
  const { fs, root, mock, sleeps } = setup({ maxDelayMs: 500 });
  mock.fail({ op: 'write', error: 'InvalidStateError', times: 10 });
  await assert.rejects(() => fs.writeFile(root, 'a.json', 'x'), code('E_FS_LOCKED'));
  assert.deepEqual(sleeps, [200, 400, 500, 500]);
});

test('réseau : fichier en nuage illisible → retry puis E_FS_UNREADABLE', async () => {
  const { fs, root, mock, sleeps } = setup();
  mock.setFile(root, 'a.json', '{}');
  mock.fail({ op: 'read', error: 'NotReadableError', times: 1 });
  assert.equal((await fs.readFile(root, 'a.json')).text, '{}');
  assert.equal(sleeps.length, 1);
  mock.fail({ op: 'read', error: 'NotReadableError', times: 99 });
  await assert.rejects(() => fs.readFile(root, 'a.json'), code('E_FS_UNREADABLE'));
});

test('écriture atomique : un échec à la fermeture laisse l’original intact', async () => {
  const { fs, root, mock } = setup({ maxAttempts: 1 });
  mock.setFile(root, 'a.json', 'ORIGINAL');
  mock.fail({ op: 'close', error: 'InvalidStateError', times: 1 });
  await assert.rejects(() => fs.writeFile(root, 'a.json', 'NOUVEAU'), code('E_FS_LOCKED'));
  assert.equal(mock.getFileText(root, 'a.json'), 'ORIGINAL');
});

test('listage, sous-dossier, suppression, sonde', async () => {
  const { fs, root, mock } = setup();
  mock.setFile(root, 'b.json', '{}');
  mock.setFile(root, 'a.json', '{}');
  assert.deepEqual(
    (await fs.listFiles(root)).map((f) => f.name),
    ['a.json', 'b.json'],
  );
  const sub = await fs.ensureSubdirectory(root, 'sous', { create: true });
  assert.equal(sub.kind, 'directory');
  await fs.removeFile(root, 'a.json');
  assert.equal(mock.has(root, 'a.json'), false);
  assert.deepEqual(await fs.probe(root), { ok: true });
  assert.deepEqual(
    mock.names(root).filter((n) => n.startsWith('.projetflow-probe')),
    [],
    'la sonde est supprimée',
  );
});

test('la sonde échoue clairement en lecture seule', async () => {
  const { fs, root, mock } = setup();
  mock.setReadOnly(root, true);
  await assert.rejects(() => fs.probe(root), code('E_FS_READONLY'));
});

test('sélecteur : non pris en charge, annulation, succès', async () => {
  const mock = createMockFs();
  const root = mock.createRoot();
  assert.equal(createFsClient({ api: {} }).isSupported(), false);
  await assert.rejects(() => createFsClient({ api: {} }).pickDirectory(), code('E_FS_UNSUPPORTED'));
  assert.equal(createFsClient({ api: { showDirectoryPicker: mock.pickerCancelling() } }).isSupported(), true);
  await assert.rejects(
    () => createFsClient({ api: { showDirectoryPicker: mock.pickerCancelling() } }).pickDirectory(),
    code('E_FS_CANCELLED'),
  );
  assert.equal(await createFsClient({ api: { showDirectoryPicker: mock.pickerReturning(root) } }).pickDirectory(), root);
});

test('permissions : interrogation et demande', async () => {
  const { fs, root, mock } = setup();
  mock.setPermission(root, 'prompt');
  assert.equal(await fs.queryPermission(root), 'prompt');
  assert.equal(await fs.requestPermission(root), 'granted');
  assert.equal(await fs.queryPermission(root), 'granted');
  mock.state.permissionResponse = 'denied';
  assert.equal(await fs.requestPermission(root), 'denied');
});
