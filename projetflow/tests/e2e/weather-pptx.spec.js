import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { serveBuild, useOpfsFolder, watchProblems, setupAdmin, createProject, horizontalOverflow } from './helpers.js';
import { readZip, slideNumbers, textOf } from '../helpers/zip-reader.js';

let site;
test.beforeAll(async () => {
  site = await serveBuild();
});
test.afterAll(() => site.close());

const goto = (page, hash) => page.evaluate((h) => (location.hash = h), hash);

test('météo : création, calcul du statut, validation, historique, génération PowerPoint (téléchargement et OneDrive) sous CSP', async ({
  context,
}) => {
  test.setTimeout(150_000);
  await useOpfsFolder(context);
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  await setupAdmin(page, site.url);
  await createProject(page, 'Migration ERP');
  const project = new URL(page.url()).hash.replace('#/projets/', '');

  await test.step('onglet « Météo » de la fiche projet et création de la météo', async () => {
    await page.getByRole('tab', { name: 'Météo', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Mettre à jour la météo' }).or(page.getByRole('link', { name: 'Mettre à jour la météo' })),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Générer PowerPoint' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Historique' })).toBeVisible();
    await page.getByRole('link', { name: 'Mettre à jour la météo' }).click();
    const form = page.getByRole('form', { name: 'Nouvelle météo' });
    await form.getByLabel('Début de la période').fill('2026-03-01');
    await form.getByLabel('Fin de la période').fill('2026-03-31');
    await form.getByLabel('Libellé de la période (facultatif)').fill('Mars 2026');
    await form.getByLabel('Statut — Qualité').selectOption('amber');
    await expect(page.locator('[data-role="global-status"]')).toContainText('Orange');
    await form.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
    await expect(page.locator('.form-error')).toContainText('justification est obligatoire');
    await form.getByLabel('Justification — Qualité').fill('Défauts relevés en recette');
    await form.getByLabel('Message clé').fill('Le projet avance, un point qualité à suivre');
    await form.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
    await expect(page.getByRole('button', { name: 'Valider la météo' })).toBeVisible();
    await page.getByRole('button', { name: 'Valider la météo' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Valider', exact: true }).click();
    await expect(page.locator('[data-role="weather-card"][data-status="amber"]')).toBeVisible();
    await expect(page.locator('[data-dimension]')).toHaveCount(9);
  });

  await test.step('historique : graphique et matrice', async () => {
    await goto(page, `#/meteo/${project}/historique`);
    await expect(page.locator('svg.weather-chart')).toBeVisible();
    await expect(page.locator('[data-role="weather-matrix"] tbody tr')).toHaveCount(9);
  });

  let downloaded;
  await test.step('présentation : aperçu puis génération, téléchargement réel et enregistrement OneDrive', async () => {
    await goto(page, `#/meteo/${project}/presentation`);
    await expect(page.locator('.pptx-slide__svg').first()).toBeVisible();
    await expect(page.locator('[data-role="preview-count"]')).toContainText('diapositive(s)');
    await page.getByRole('button', { name: 'Générer le PowerPoint' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Télécharger et enregistrer dans OneDrive').check();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Générer la présentation' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^Meteo-PRJ-\d{4}-\d{3}-2026-03-31\.pptx$/);
    const path = await download.path();
    downloaded = await readFile(path);
    await expect(dialog).toContainText('Présentation générée');
    await expect(dialog).toContainText('Aucune donnée n’a quitté votre poste');
    await expect(dialog).toContainText('presentations/');
    await dialog.getByRole('button', { name: 'Fermer' }).first().click();
  });

  await test.step('le fichier téléchargé est une présentation valide ; l’exemplaire OneDrive est identique', async () => {
    const files = readZip(downloaded);
    expect(files['[Content_Types].xml']).toBeTruthy();
    expect(slideNumbers(files).length).toBeGreaterThanOrEqual(4);
    expect(textOf(files, 'ppt/slides/slide1.xml')).toContain('Migration ERP');
    expect(textOf(files, 'ppt/slides/slide2.xml')).toContain('Météo globale : Orange');
    expect(textOf(files, 'ppt/slides/slide3.xml')).toContain('Défauts relevés en recette');
    const stored = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const folder = await (await root.getDirectoryHandle('presentations')).entries();
      const names = [];
      for await (const [name] of folder) names.push(name);
      const project = await (await root.getDirectoryHandle('presentations')).getDirectoryHandle(names[0]);
      const out = [];
      for await (const [name, handle] of project.entries())
        out.push({ name, bytes: Array.from(new Uint8Array(await (await handle.getFile()).arrayBuffer())) });
      return out;
    });
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toMatch(/\.pptx$/);
    expect(Buffer.from(stored[0].bytes).equals(downloaded)).toBe(true);
    await expect(page.getByRole('main')).toContainText('Réussie');
  });
  expect(problems).toEqual([]);
});

test('météo : un Utilisateur consulte sans pouvoir créer ni générer ; 360 px sans débordement', async ({ context }) => {
  test.setTimeout(90_000);
  await useOpfsFolder(context);
  const page = await context.newPage();
  await page.setViewportSize({ width: 360, height: 740 });
  await setupAdmin(page, site.url);
  await createProject(page, 'Migration ERP');
  const project = new URL(page.url()).hash.replace('#/projets/', '');
  const overflowing = [];
  for (const hash of [
    '#/meteo',
    `#/meteo/${project}/nouvelle`,
    `#/meteo/${project}/historique`,
    `#/meteo/${project}/presentation`,
    '#/parametres/presentations',
    '#/parametres/meteo',
  ]) {
    await goto(page, hash);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const overflow = await horizontalOverflow(page);
    if (overflow > 0) overflowing.push(`${hash} (+${overflow} px)`);
  }
  expect(overflowing, 'routes qui débordent à 360 px').toEqual([]);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Utilisateur' }).click();
  await goto(page, `#/meteo/${project}`);
  await expect(page.locator('[data-role="weather-card"]')).toBeVisible();
  await expect(page.locator('[data-action="new-weather"]')).toHaveCount(0);
  await goto(page, `#/meteo/${project}/nouvelle`);
  await expect(page.getByRole('heading', { level: 1, name: 'Nouvelle météo' })).toHaveCount(0);
});
