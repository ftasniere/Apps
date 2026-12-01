import { test, expect } from '@playwright/test';
import { serveBuild, useOpfsFolder, watchProblems, setupAdmin, createProject } from './helpers.js';

let site;
test.beforeAll(async () => {
  site = await serveBuild();
});
test.afterAll(() => site.close());

const goto = (page, hash) => page.evaluate((h) => (location.hash = h), hash);
const pickProject = async (select) => {
  const label = await select.locator('option', { hasText: 'Migration ERP' }).first().textContent();
  await select.selectOption({ label });
};
const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();

test('documentation projet : création, revue, validation, publication, génération DOCX depuis un modèle', async ({ context }) => {
  test.setTimeout(120_000);
  await useOpfsFolder(context);
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  await setupAdmin(page, site.url);
  await createProject(page, 'Migration ERP');

  await test.step('création d’un document en brouillon', async () => {
    await goto(page, '#/documents/nouveau');
    await page.getByLabel(/^Titre/).fill('Charte du projet');
    await pickProject(page.getByLabel(/^Projet/));
    await page.getByLabel('Type *', { exact: true }).selectOption('charter');
    await page.getByRole('button', { name: 'Créer le document' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Charte du projet');
    await expect(page.getByRole('main')).toContainText('Brouillon');
  });

  await test.step('revue, validation puis publication (signature par empreinte)', async () => {
    await tab(page, 'Revue');
    await page.locator('[data-action="request-review"]').click();
    const review = page.getByRole('dialog');
    await review.getByLabel(/Alex Exemple/).check();
    await review.getByRole('button', { name: 'Envoyer la demande' }).click();
    await expect(page.getByRole('main')).toContainText('En revue');
    await tab(page, 'Revue');
    await page.locator('[data-action="respond-review"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer ma réponse' }).click();
    await expect(page.getByRole('main')).toContainText('À valider');
    await tab(page, 'Revue');
    await page.locator('[data-action="validate"]').click();
    await page
      .getByRole('dialog')
      .getByLabel(/^Commentaire/)
      .fill('Conforme');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Enregistrer|Valider|Confirmer/ })
      .click();
    await expect(page.getByRole('main')).toContainText('Validé');
    await tab(page, 'Revue');
    await expect(page.getByRole('main')).toContainText('Empreinte de signature');
    await page.locator('[data-action="publish"]').click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Publier|Confirmer|Enregistrer/ })
      .click();
    await expect(page.getByRole('main')).toContainText('Publié');
  });

  await test.step('un document publié n’est plus modifiable directement', async () => {
    await expect(page.getByRole('link', { name: 'Modifier' })).toHaveCount(0);
    await tab(page, 'Versions');
    await expect(page.locator('[data-action="new-version"]')).toBeVisible();
  });

  await test.step('modèles standards puis génération d’un fichier DOCX enregistré dans le dossier de données', async () => {
    await goto(page, '#/documents/modeles');
    await page.locator('[data-action="seed-templates"]').click();
    await expect(page.getByRole('row')).toHaveCount(11);
    await page.getByRole('button', { name: /^Générer depuis Charte projet/ }).click();
    const dialog = page.getByRole('dialog');
    await pickProject(dialog.getByLabel(/^Projet/));
    await dialog.getByRole('button', { name: 'Générer le document' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Charte projet');
    await expect(page.getByRole('main')).toContainText('documents/');
    const stored = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const folder = await (
        await root.getDirectoryHandle('documents')
      ).getDirectoryHandle(
        await (async () => {
          const names = [];
          for await (const [name] of (await root.getDirectoryHandle('documents')).entries()) names.push(name);
          return names[0];
        })(),
      );
      const files = [];
      for await (const [name, handle] of folder.entries()) files.push({ name, size: (await handle.getFile()).size });
      return files;
    });
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toMatch(/\.docx$/);
    expect(stored[0].size).toBeGreaterThan(500);
  });

  await test.step('bibliothèque : recherche plein texte et écran de diffusion', async () => {
    await goto(page, '#/documents');
    await page.getByLabel(/^Rechercher/).fill('charte');
    await page.getByLabel(/^Rechercher/).press('Enter');
    await expect(page.getByRole('main')).toContainText('Charte du projet');
    await goto(page, '#/documents/diffusion');
    await expect(page.getByRole('heading', { level: 2, name: 'Publications récentes' })).toBeVisible();
  });

  expect(problems).toEqual([]);
});

test('documentation projet : un Utilisateur consulte la bibliothèque sans pouvoir créer', async ({ context }) => {
  test.setTimeout(60_000);
  await useOpfsFolder(context);
  const page = await context.newPage();
  await page.setViewportSize({ width: 360, height: 740 });
  await setupAdmin(page, site.url);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Utilisateur' }).click();
  await goto(page, '#/documents');
  await expect(page.getByRole('heading', { level: 1, name: 'Bibliothèque documentaire' })).toBeVisible();
  await expect(page.locator('[data-action="new-document"]')).toHaveCount(0);
  const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
  expect(overflow).toBe(0);
});
