import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import http from 'node:http';
import { readFile } from 'node:fs/promises';

const url = pathToFileURL(resolve('dist/projetflow.html')).href;

// L'API de dossiers (OPFS) est interdite en file:// : le test OneDrive sert le build en http://127.0.0.1 (contexte sûr).
let server;
let httpUrl;
test.beforeAll(async () => {
  server = http.createServer(async (_req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(await readFile(resolve('dist/projetflow.html')));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  httpUrl = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(() => new Promise((done) => server.close(done)));

test('démarre en file:// sans erreur console et ouvre le menu Profil au clavier', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));

  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenue dans ProjetFlow');

  await page.getByRole('button', { name: 'Profil' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu', { name: 'Profil' })).toBeVisible();
  await expect(page.getByRole('menuitemradio', { name: 'Utilisateur' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('première configuration, déconnexion puis reconnexion Administrateur (IndexedDB réel)', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  // Mot de passe généré à l'exécution : aucun secret dans le dépôt.
  const secret = `${crypto.randomUUID()}-Aa1`;

  await page.goto(url);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const dialog = page.getByRole('dialog', { name: /Première configuration/ });
  await dialog.getByLabel('Identifiant').fill('admin.e2e');
  await dialog.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await dialog.getByLabel(/^Mot de passe/).fill(secret);
  await dialog.getByLabel('Confirmer le mot de passe').fill(secret);
  await dialog.getByRole('button', { name: 'Créer le compte' }).click();
  await expect(page.locator('[data-role="current-profile"]')).toHaveText('Administrateur');

  // La session survit au rechargement (IndexedDB).
  await page.reload();
  await expect(page.locator('[data-role="current-profile"]')).toHaveText('Administrateur');
  await expect(page.getByRole('link', { name: 'Utilisateurs' })).toBeVisible();

  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  await expect(page.locator('[data-role="current-profile"]')).toHaveText('Utilisateur');
  await expect(page.getByRole('link', { name: 'Utilisateurs' })).toBeHidden();
  expect(problems).toEqual([]);
});

test('OneDrive (dossier synchronisé) : sélection, consentement, écriture réelle via la vraie API de fichiers', async ({ context }) => {
  // Le sélecteur natif n'est pas pilotable : il est remplacé par un vrai dossier du navigateur (OPFS),
  // qui expose les mêmes FileSystemDirectoryHandle que le dossier OneDrive synchronisé.
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const watch = (page) => {
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));
  };
  const secret = `${crypto.randomUUID()}-Aa1`;

  const page = await context.newPage();
  watch(page);
  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();

  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  const indicator = page.locator('[data-role="sync-status"]');
  await expect(indicator).toContainText('À jour');

  const files = () =>
    page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const names = [];
      for await (const [name] of root.entries()) names.push(name);
      return names.sort();
    });
  expect((await files()).filter((n) => n.endsWith('.json'))).toHaveLength(12);

  // Nouvel onglet : le dossier est connu mais sans autorisation de session → fenêtre de consentement.
  const second = await context.newPage();
  watch(second);
  await second.goto(httpUrl);
  const consent = second.getByRole('dialog', { name: 'Accès aux données OneDrive' });
  await expect(consent).toContainText(
    'L’application doit accéder au dossier OneDrive afin de lire et enregistrer les données de gestion de projets. Souhaitez-vous autoriser cet accès ?',
  );
  await consent.getByRole('button', { name: 'Mémoriser cette autorisation' }).click();
  await expect(second.locator('[data-role="sync-status"]')).toContainText('À jour');

  // Décision mémorisée : plus de fenêtre au rechargement.
  await second.reload();
  await expect(second.locator('[data-role="sync-status"]')).toContainText('À jour');
  await expect(second.getByRole('dialog')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Projets (vrai navigateur) : création, liste, recherche, fiche à onglets et export, sans erreur console', async ({ context }) => {
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const secret = `${crypto.randomUUID()}-Aa1`;

  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  await expect(page.locator('[data-role="sync-status"]')).toContainText('À jour');

  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('link', { name: 'Nouveau projet' }).click();
  await page.getByRole('button', { name: 'Ajouter une personne' }).click();
  const person = page.getByRole('dialog', { name: 'Ajouter une personne' });
  await person.getByLabel(/^Nom affiché/).fill('Alex Exemple');
  await person.getByRole('button', { name: 'Ajouter' }).click();
  await expect(person).toBeHidden(); // la modale rend la page inerte tant qu'elle est ouverte
  await page.getByLabel(/^Nom du projet/).fill('Refonte du portail');
  await page.getByLabel(/^Chef de projet/).selectOption({ label: 'Alex Exemple' });
  await page.getByLabel('Budget prévu').fill('12 500,00');
  await page.getByRole('button', { name: 'Créer le projet' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Refonte du portail' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(10);
  await page.getByRole('tab', { name: 'Budget' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Budget' })).toContainText('12');

  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await expect(page.getByRole('row', { name: /Refonte du portail/ })).toBeVisible();
  await page.getByLabel(/^Rechercher/).fill('inexistant');
  await expect(page.getByText('Aucun projet ne correspond')).toBeVisible();
  await page.getByLabel(/^Rechercher/).fill('refonte');
  await expect(page.getByRole('row', { name: /Refonte du portail/ })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter en CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^projets-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(problems).toEqual([]);
});
