import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, until, dialog, topDialog, syncLabelOf, bootstrapAdminViaUi } from '../../helpers/app.js';
import { createRepository } from '../../../src/data/repositories/base-repository.js';
import { parseEnvelope, sealEnvelope } from '../../../src/data/envelope.js';
import { openLocalDb, localStores } from '../../../src/core/idb.js';
import { CONSENT_TEXT } from '../../../src/ui/components/onedrive-connect-modal.js';

const DATA_ROUTE = '/parametres/emplacement';

/** Administrateur connecté, dossier choisi via l'écran « Emplacement des données ». */
async function adminWithFolder(options = {}) {
  const env = await boot(options);
  await bootstrapAdminViaUi(env);
  const root = env.mockFs.createRoot('ProjetFlow');
  env.app.onedrive.setPicker(env.mockFs.pickerReturning(root));
  env.app.router.navigate(DATA_ROUTE);
  const pick = await until(() => env.root.querySelector('[data-action="pick-folder"]'), { label: 'bouton de sélection' });
  pick.click();
  await until(() => env.app.onedrive.access.state() === 'ready', { label: 'accès prêt' });
  await until(() => syncLabelOf(env.root) === 'À jour', { label: 'indicateur à jour' });
  return { ...env, folder: root };
}
const repoOf = (env) =>
  createRepository({
    domain: 'tasks',
    collection: 'tasks',
    prefix: 'tsk',
    engine: env.app.onedrive.engine,
    assertCan: (p) => env.app.auth.assertCan(p),
    permissions: { read: 'projects.read', write: 'projects.update' },
    actorId: () => env.app.auth.state().user.id,
    now: () => env.clock.t,
  });
const diskTasks = (env) => parseEnvelope(env.mockFs.getFileText(env.folder, 'tasks.json'));
const reboot = (env) => {
  env.app.stop();
  return boot({ factory: env.factory, clock: env.clock, mockFs: env.mockFs });
};

test('l’Administrateur sélectionne le dossier : fichiers initialisés, référence mémorisée, indicateur à jour', async () => {
  const env = await adminWithFolder();
  assert.equal(env.mockFs.names(env.folder).filter((n) => n.endsWith('.json')).length, 17);
  await until(() => env.root.querySelector('[data-role="folder-name"]')?.textContent === 'ProjetFlow', { label: 'dossier affiché' });
  const saved = await env.app.onedrive.location.load();
  assert.equal(saved.folderName, 'ProjetFlow');
  assert.equal(saved.lastSync.status, 'ok');
  assert.equal(syncLabelOf(env.root), 'À jour');
  const actions = (await env.app.audit.listAsync()).map((e) => e.action);
  for (const a of ['onedrive.folder.select', 'onedrive.init', 'onedrive.connect']) assert.ok(actions.includes(a), a);
  env.app.stop();
});

test('un profil non Administrateur ne peut pas ouvrir l’écran Emplacement des données', async () => {
  const { app, win } = await boot();
  app.router.navigate(DATA_ROUTE);
  assert.equal(win.location.hash, '#/');
  assert.equal(app.onedrive.access.state(), 'unconfigured');
  app.stop();
});

test('consentement au rechargement : texte exact et quatre choix', async () => {
  const first = await adminWithFolder();
  const next = await reboot(first);
  const dlg = await until(dialog, { label: 'fenêtre de consentement' });
  assert.ok(dlg.textContent.includes(CONSENT_TEXT));
  assert.deepEqual(
    [...dlg.querySelectorAll('[data-choice]')].map((b) => b.textContent.trim()),
    ['Autoriser', 'Autoriser une seule fois', 'Mémoriser cette autorisation', 'Refuser'],
  );
  assert.equal(syncLabelOf(next.root), 'Accès OneDrive à autoriser');
  next.app.stop();
});

test('Refuser : mode local, aucune permission demandée', async () => {
  const first = await adminWithFolder();
  const calls = first.mockFs.state.requestCalls;
  const next = await reboot(first);
  const dlg = await until(dialog);
  dlg.querySelector('[data-choice="deny"]').click();
  await until(() => next.app.onedrive.access.state() === 'declined');
  assert.equal(first.mockFs.state.requestCalls, calls);
  assert.equal(syncLabelOf(next.root), 'Mode local (OneDrive refusé)');
  assert.equal(next.app.onedrive.fileStore.isAttached(), false);
  next.app.stop();
});

test('Autoriser : permission demandée, accès rétabli, indicateur à jour', async () => {
  const first = await adminWithFolder();
  first.mockFs.setPermission(first.folder, 'prompt');
  const next = await reboot(first);
  const dlg = await until(dialog);
  dlg.querySelector('[data-choice="allow"]').click();
  await until(() => next.app.onedrive.access.state() === 'ready');
  await until(() => syncLabelOf(next.root) === 'À jour');
  assert.equal(first.mockFs.state.requestCalls > 0, true);
  next.app.stop();
});

test('Mémoriser : plus de fenêtre au chargement suivant', async () => {
  const first = await adminWithFolder();
  const second = await reboot(first);
  (await until(dialog)).querySelector('[data-choice="remember"]').click();
  await until(() => second.app.onedrive.access.state() === 'ready');
  const third = await reboot(second);
  await until(() => third.app.onedrive.access.state() === 'ready');
  assert.equal(dialog(), null);
  third.app.stop();
});

test('permission refusée par le navigateur : message, fenêtre conservée', async () => {
  const first = await adminWithFolder();
  first.mockFs.setPermission(first.folder, 'prompt');
  first.mockFs.state.permissionResponse = 'denied';
  const next = await reboot(first);
  const dlg = await until(dialog);
  dlg.querySelector('[data-choice="allow"]').click();
  await until(() => dlg.querySelector('[role="alert"]:not([hidden])'));
  assert.match(dlg.querySelector('[role="alert"]').textContent, /n’a pas accordé l’accès/);
  assert.equal(next.app.onedrive.fileStore.isAttached(), false);
  next.app.stop();
});

test('hors ligne : la file d’attente est visible puis rejouée à la reprise', async () => {
  const env = await adminWithFolder();
  const repo = repoOf(env);
  env.mockFs.setPermission(env.folder, 'prompt');
  const created = await repo.create({ name: 'Rédiger' });
  assert.equal(created.status, 'queued');
  assert.equal(syncLabelOf(env.root), 'Autorisation requise · 1 en attente');

  env.root.querySelector('[data-role="sync-status"]').click();
  const dlg = await until(topDialog);
  await until(() => dlg.querySelector('table'), { label: 'tableau de la file' });
  assert.equal(dlg.querySelectorAll('table')[0].querySelectorAll('tbody tr').length, 1);
  assert.match(dlg.textContent, /tasks/);

  env.mockFs.setPermission(env.folder, 'granted');
  (await until(() => dlg.querySelector('[data-action="sync-now"]'))).click();
  await until(() => syncLabelOf(env.root) === 'À jour');
  assert.equal(diskTasks(env).tasks.length, 1);
  assert.equal(diskTasks(env).tasks[0].name, 'Rédiger');
  assert.ok((await env.app.audit.listAsync()).some((e) => e.action === 'onedrive.queue.replay'));
  env.app.stop();
});

test('conflit : fenêtre de résolution, choix explicite, aucune perte (version écartée archivée)', async () => {
  const env = await adminWithFolder();
  const repo = repoOf(env);
  const { entity } = await repo.create({ name: 'Concevoir', progress: 0 });
  env.mockFs.setPermission(env.folder, 'prompt');
  await repo.update(entity.id, { progress: 30 });
  env.mockFs.setPermission(env.folder, 'granted');
  const theirs = await sealEnvelope(
    { ...diskTasks(env), tasks: [{ ...diskTasks(env).tasks[0], progress: 70 }] },
    { now: env.clock.t, updatedBy: 'usr_AUTRE' },
  );
  env.mockFs.setFile(env.folder, 'tasks.json', JSON.stringify(theirs));

  env.root.querySelector('[data-role="sync-status"]').click();
  const details = await until(topDialog);
  (await until(() => details.querySelector('[data-action="sync-now"]'))).click();
  await until(() => syncLabelOf(env.root) === 'Conflit à résoudre');
  assert.equal(diskTasks(env).tasks[0].progress, 70, 'la version distante n’est pas écrasée');

  (await until(() => details.querySelector('[data-action="resolve"]'))).click();
  const modal = await until(() => (topDialog() !== details ? topDialog() : null));
  assert.match(modal.textContent, /tasks\/.*\/progress/);
  assert.match(modal.textContent, /Ma version : 30/);
  assert.match(modal.textContent, /Version distante : 70/);
  modal.querySelector('form').requestSubmit(); // aucun choix : refusé
  await until(() => modal.querySelector('[role="alert"]:not([hidden])'));
  assert.match(modal.textContent, /Choisissez une version/);
  modal.querySelector('input[id$="-theirs"]').checked = true;
  modal.querySelector('form').requestSubmit();
  await until(() => syncLabelOf(env.root) === 'À jour');

  assert.equal(diskTasks(env).tasks[0].progress, 70);
  const archive = await localStores(await openLocalDb(env.factory)).conflictArchive.values();
  assert.equal(archive.length, 1);
  assert.equal(archive[0].mine.tasks[0].progress, 30, 'ma version reste archivée');
  assert.ok((await env.app.audit.listAsync()).some((e) => e.action === 'onedrive.conflict.resolved'));
  env.app.stop();
});

test('l’indicateur guide un poste sans dossier configuré', async () => {
  const { root, app } = await boot();
  assert.equal(syncLabelOf(root), 'OneDrive non configuré');
  root.querySelector('[data-role="sync-status"]').click();
  assert.match(root.querySelector('[aria-live]').textContent, /Demandez à un administrateur/);
  app.stop();
});

test('navigateur sans accès aux dossiers : message explicite', async () => {
  const { setupDom } = await import('../../helpers/setup-dom.js');
  const { createApp } = await import('../../../src/app.js');
  const win = setupDom();
  const app = createApp({ root: document.getElementById('app'), win, idb: null, iterations: 1000, onedrive: { fsApi: {} } });
  const warn = console.warn;
  console.warn = () => {};
  try {
    await app.start();
  } finally {
    console.warn = warn;
  }
  assert.equal(syncLabelOf(document.getElementById('app')), 'OneDrive indisponible (navigateur)');
  app.stop();
});
