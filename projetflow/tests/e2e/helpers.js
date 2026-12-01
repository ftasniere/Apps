import { expect } from '@playwright/test';
import http from 'node:http';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

/** Sert le build en http://127.0.0.1 (OPFS interdit en file://). Retourne { url, close }. */
export async function serveBuild() {
  const server = http.createServer(async (_req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(await readFile(resolve('dist/projetflow.html')));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((done) => server.close(done)) };
}

/** Le sélecteur natif n'est pas pilotable : remplacé par un vrai dossier du navigateur (OPFS). */
export const useOpfsFolder = (context) =>
  context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });

export function watchProblems(page, problems) {
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
}

export const newSecret = () => `${crypto.randomUUID()}-Aa1`;

/** Première configuration de l'Administrateur puis choix du dossier de données. */
export async function setupAdmin(page, url, { login = 'admin.e2e', secret = newSecret() } = {}) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill(login);
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();
  await goNav(page, 'Emplacement des données');
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  await expect(page.locator('[data-role="sync-status"]')).toContainText('À jour');
  return { login, secret };
}

/** Crée un projet via l'interface (l'Administrateur doit être connecté, dossier prêt). */
export async function createProject(page, name = 'Refonte du portail') {
  await goNav(page, 'Projets', { exact: true });
  await page.getByRole('link', { name: 'Nouveau projet' }).click();
  await page.getByRole('button', { name: 'Ajouter une personne' }).click();
  const person = page.getByRole('dialog', { name: 'Ajouter une personne' });
  await person.getByLabel(/^Nom affiché/).fill('Alex Exemple');
  await person.getByRole('button', { name: 'Ajouter' }).click();
  await expect(person).toBeHidden();
  await page.getByLabel(/^Nom du projet/).fill(name);
  await page.getByLabel(/^Chef de projet/).selectOption({ label: 'Alex Exemple' });
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** Largeur du contenu au-delà de la fenêtre, en pixels (0 = aucun défilement horizontal de la page). */
export const horizontalOverflow = (page) =>
  page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

/** Ouvre le menu s'il est replié (petit écran), puis suit un lien du menu principal (jamais le fil d'Ariane, qui répète certains noms). */
export async function goNav(page, name, { exact = false } = {}) {
  const toggle = page.getByRole('button', { name: 'Menu', exact: true });
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name, exact }).click();
}
