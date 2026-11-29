import { test, expect } from '@playwright/test';
import { serveBuild, useOpfsFolder, watchProblems, setupAdmin, createProject } from './helpers.js';

let site;
test.beforeAll(async () => {
  site = await serveBuild();
});
test.afterAll(() => site.close());

const goto = (page, hash) => page.evaluate((h) => (location.hash = h), hash);
const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
const pickProject = async (select) => {
  const label = await select.locator('option', { hasText: 'Migration ERP' }).first().textContent();
  await select.selectOption({ label });
};

test('communication : création, validation, diffusion simulée ; réunion et compte rendu ; notifications', async ({ context }) => {
  test.setTimeout(150_000);
  await useOpfsFolder(context);
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  await setupAdmin(page, site.url);
  await createProject(page, 'Migration ERP');

  await test.step('partie prenante puis création d’une communication en brouillon', async () => {
    await goto(page, '#/communication/parties-prenantes');
    await page.locator('[data-action="new-stakeholder"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/^Nom/).fill('Camille Client');
    await dialog.getByLabel(/^Référence de contact/).fill('camille.client@exemple.test');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('main')).toContainText('Camille Client');

    await goto(page, '#/communication/nouveau');
    await pickProject(page.getByLabel(/^Projet/));
    await page.getByLabel(/^Objet/).fill('Lancement du projet');
    await page.getByLabel('Validateur').selectOption({ label: 'Alex Exemple' });
    await page.getByLabel('Message', { exact: true }).fill('# Lancement\n\nLe projet démarre le 2 mars.');
    await page.getByLabel(/Camille Client/).check();
    await page.getByRole('button', { name: 'Créer la communication' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lancement du projet' })).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Brouillon');
  });

  await test.step('validation (motif exigé pour l’auteur) puis diffusion : rien ne part sans confirmation', async () => {
    await page.locator('[data-action="submit"]').click();
    await expect(page.getByRole('main')).toContainText('En revue');
    await page.locator('[data-action="approve"]').click();
    const decision = page.getByRole('dialog');
    await decision.getByRole('button', { name: 'Valider', exact: true }).click();
    await expect(decision).toContainText('motif est obligatoire');
    await decision.getByLabel(/^Commentaire/).fill('Urgence');
    await decision.getByRole('button', { name: 'Valider', exact: true }).click();
    await expect(page.getByRole('main')).toContainText('Validé');
    await page.locator('[data-action="send"]').click();
    const send = page.getByRole('dialog');
    await send.getByRole('button', { name: /Confirmer et enregistrer/ }).click();
    await expect(send).toContainText('confirmée explicitement');
    await send.getByLabel(/Je confirme/).check();
    await send.getByRole('button', { name: /Confirmer et enregistrer/ }).click();
    await expect(page.getByRole('main')).toContainText('Envoyé');
    await expect(page.getByRole('main')).toContainText('aucun envoi automatique');
    await expect(page.getByRole('link', { name: 'Ouvrir dans la messagerie' })).toHaveAttribute('href', /^mailto:\?subject=/);
  });

  await test.step('réunion, compte rendu généré, action transformée en tâche', async () => {
    await goto(page, '#/communication/reunions');
    await page.locator('[data-action="new-meeting"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel(/^Titre/).fill('Comité de pilotage n°1');
    await form.getByLabel(/^Date et heure/).fill('2026-04-02T09:30');
    await form.getByLabel(/^Animateur/).selectOption({ label: 'Alex Exemple' });
    await form.getByLabel(/^Ordre du jour/).fill('Avancement\nRisques');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Comité de pilotage n°1' })).toBeVisible();
    await tab(page, 'Actions');
    await page.locator('[data-action="add-action"]').click();
    const action = page.getByRole('dialog');
    await action.getByLabel(/^Action/).fill('Diffuser le compte rendu');
    await action.getByLabel(/^Responsable/).selectOption({ label: 'Alex Exemple' });
    await action.getByLabel(/^Échéance/).fill('2026-04-09');
    await action.getByRole('button', { name: 'Enregistrer' }).click();
    await tab(page, 'Actions');
    await page.locator('[data-action="action-to-task"]').click();
    await expect(page.getByRole('main')).toContainText('Tâche créée');
    await tab(page, 'Compte rendu');
    await page.locator('[data-action="generate-minutes"]').click();
    await expect(page.locator('.document-preview')).toContainText('Compte rendu — Comité de pilotage n°1');
    await expect(page.locator('.document-preview')).toContainText('Diffuser le compte rendu');
  });

  await test.step('centre de notifications et tableau de bord', async () => {
    await goto(page, '#/communication/notifications');
    await expect(page.getByRole('heading', { level: 1, name: 'Centre de notifications' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Règles/ })).toBeVisible();
    await goto(page, '#/communication');
    await expect(page.locator('[data-kpi="done"]')).toContainText('1');
    await expect(page.getByRole('main')).toContainText('Couverture de la communication');
  });
  expect(problems).toEqual([]);
});

test('communication : un Utilisateur consulte sans pouvoir créer ; 360 px sans débordement', async ({ context }) => {
  test.setTimeout(90_000);
  await useOpfsFolder(context);
  const page = await context.newPage();
  await page.setViewportSize({ width: 360, height: 740 });
  await setupAdmin(page, site.url);
  await createProject(page, 'Migration ERP');
  const overflowing = [];
  for (const hash of [
    '#/communication',
    '#/communication/plan',
    '#/communication/parties-prenantes',
    '#/communication/matrice',
    '#/communication/liste',
    '#/communication/reunions',
    '#/communication/notifications',
    '#/communication/diffusions',
  ]) {
    await goto(page, hash);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
    if (overflow > 0) overflowing.push(`${hash} (+${overflow} px)`);
  }
  expect(overflowing, 'routes qui débordent à 360 px').toEqual([]);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Utilisateur' }).click();
  await goto(page, '#/communication/liste');
  await expect(page.getByRole('heading', { level: 1, name: 'Communications' })).toBeVisible();
  await expect(page.locator('[data-action="new-communication"]')).toHaveCount(0);
  await goto(page, '#/communication/nouveau');
  await expect(page.getByRole('heading', { level: 1, name: 'Nouvelle communication' })).toHaveCount(0);
});
