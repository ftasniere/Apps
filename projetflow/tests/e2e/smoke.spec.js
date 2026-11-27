import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const url = pathToFileURL(resolve('dist/projetflow.html')).href;

test('démarre en file:// sans erreur console et ouvre la modale Profil', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));

  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenue dans ProjetFlow');
  await page.getByRole('button', { name: 'Profil' }).click();
  await expect(page.getByRole('dialog', { name: 'Choisir un profil' })).toBeVisible();
  await expect(page.getByLabel('Utilisateur')).toBeChecked();
  expect(problems).toEqual([]);
});
