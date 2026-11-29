import { test, expect } from '@playwright/test';
import { serveBuild, useOpfsFolder, watchProblems, setupAdmin, createProject, horizontalOverflow } from './helpers.js';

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

test('boîte à outils : création, revue, validation, publication, recherche, recommandation, tâche depuis une fiche, droits', async ({
  context,
}) => {
  test.setTimeout(150_000);
  await useOpfsFolder(context);
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  await setupAdmin(page, site.url);
  await createProject(page, 'Migration ERP');

  await test.step('création d’une fiche en brouillon par le formulaire', async () => {
    await goto(page, '#/methodes/nouvelle');
    await page.getByLabel(/^Titre/).fill('Registre des risques');
    await page.getByLabel('Description courte').fill('Suivre et prioriser les risques du projet');
    await page.getByLabel(/^Phase \*/).selectOption('framing');
    await page.getByLabel(/^Catégorie/).selectOption('risks');
    await page.getByLabel(/^Type \*/).selectOption('method');
    await page.getByLabel(/^Mots-clés/).fill('risque, registre');
    await page.getByLabel('Étapes').fill('Identifier les risques | Atelier de recensement\nÉvaluer la criticité');
    await page.getByRole('button', { name: 'Créer la fiche' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Registre des risques');
    await expect(page.getByRole('main')).toContainText('Brouillon');
  });

  await test.step('revue, validation puis publication', async () => {
    await page.locator('[data-action="request-review"]').click();
    const review = page.getByRole('dialog');
    await review
      .getByLabel(/Alex Exemple/)
      .first()
      .check();
    await review.getByLabel('Validateur').selectOption({ label: 'Alex Exemple' });
    await review.getByRole('button', { name: 'Envoyer en revue' }).click();
    await expect(page.getByRole('main')).toContainText('En revue');
    await tab(page, 'Revue et validation');
    await page.locator('[data-action="respond-review"]').click();
    await page.getByRole('dialog').getByLabel('Réponse').selectOption('accepted');
    await page.getByRole('dialog').getByRole('button', { name: 'Envoyer la réponse' }).click();
    await expect(page.getByRole('main')).toContainText('À valider');
    await tab(page, 'Revue et validation');
    await page.locator('[data-action="validate"]').click();
    await page.getByRole('dialog').getByLabel('Décision').selectOption('approved');
    await page.getByRole('dialog').getByRole('button', { name: 'Valider la décision' }).click();
    await expect(page.getByRole('main')).toContainText('Validée');
    await page.locator('[data-action="publish"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publier' }).click();
    await expect(page.getByRole('main')).toContainText('Publiée');
    await expect(page.getByRole('link', { name: 'Modifier' })).toHaveCount(0);
  });

  await test.step('recherche par phase et mot-clé, favori', async () => {
    await goto(page, '#/methodes/recherche');
    await page.getByLabel('Phase', { exact: true }).selectOption('framing');
    await page.getByLabel('Rechercher une fiche').fill('registre');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page.locator('[data-role="result-count"]')).toContainText('1 fiche(s)');
    await page.getByLabel('Rechercher une fiche').fill('registre -risques');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page.locator('[data-role="result-count"]')).toContainText('0 fiche(s)');
  });

  await test.step('recommandation dans le projet et création d’une tâche depuis la fiche', async () => {
    await goto(page, '#/methodes/recommandations');
    await pickProject(page.getByLabel('Projet', { exact: true }));
    await page.locator('[data-action="recommend"]').click();
    await expect(page.getByRole('main')).toContainText('Pourquoi');
    await goto(page, '#/methodes');
    await page.getByRole('link', { name: 'Registre des risques' }).click();
    await tab(page, 'Utilisation');
    await page.locator('[data-action="create-task"]').click();
    const dialog = page.getByRole('dialog');
    await pickProject(dialog.getByLabel(/^Projet/));
    await dialog.getByRole('button', { name: 'Créer' }).click();
    await tab(page, 'Utilisation');
    await expect(page.getByRole('main')).toContainText('Tâches : 1');
  });

  await test.step('mise en page mobile sans défilement horizontal', async () => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const hash of ['#/methodes', '#/methodes/recherche', '#/methodes/tableau-de-bord', '#/parametres/methodes']) {
      await goto(page, hash);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await horizontalOverflow(page), hash).toBe(0);
    }
  });

  expect(problems).toEqual([]);
});
