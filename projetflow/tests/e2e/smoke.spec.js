import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const url = pathToFileURL(resolve('dist/projetflow.html')).href;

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
