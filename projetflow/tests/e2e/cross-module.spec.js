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

test('parcours transverse : menu, recherche globale, notifications, tableau de bord projet, profil Utilisateur, mobile', async ({
  context,
}) => {
  test.setTimeout(150_000);
  await useOpfsFolder(context);
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  await setupAdmin(page, site.url);
  await createProject(page, 'Migration ERP');

  await test.step('menu groupé et fil d’Ariane', async () => {
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    for (const label of ['Pilotage', 'Collaboration', 'Paramétrage'])
      await expect(nav.locator('.nav__group-label', { hasText: label })).toBeVisible();
    for (const link of ['Documents', 'Communication', 'Méthodes', 'Météo projet'])
      await expect(nav.getByRole('link', { name: link, exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Fil d’Ariane' }).getByText('Migration ERP')).toBeVisible();
  });

  await test.step('un document en attente de validation alimente notifications et tableau de bord du projet', async () => {
    await goto(page, '#/documents/nouveau');
    await page.getByLabel(/^Titre/).fill('Cahier des charges fournisseur');
    await pickProject(page.getByLabel(/^Projet/));
    await page.getByLabel('Type *', { exact: true }).selectOption('charter');
    await page.getByRole('button', { name: 'Créer le document' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cahier des charges fournisseur');
    await page.getByRole('tab', { name: /^Revue/ }).click();
    await page.locator('[data-action="request-review"]').click();
    await page
      .getByRole('dialog')
      .getByLabel(/Alex Exemple/)
      .check();
    await page.getByRole('dialog').getByRole('button', { name: 'Envoyer la demande' }).click();
    await page.getByRole('tab', { name: /^Revue/ }).click();
    await page.locator('[data-action="respond-review"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer ma réponse' }).click();
    await expect(page.getByRole('main')).toContainText('À valider');
    const bell = page.getByRole('button', { name: /^Notifications/ });
    await expect(bell).toHaveAccessibleName(/non lue/);
    await bell.click();
    await expect(page.getByRole('region', { name: 'Dernières notifications' })).toContainText('Document à valider');
    await page.keyboard.press('Escape');
    await goto(page, '#/projets');
    await page.getByRole('link', { name: 'Migration ERP' }).first().click();
    const overview = page.getByRole('region', { name: 'Vue d’ensemble des modules' });
    await expect(overview).toContainText('Documents en attente de validation (1)');
    await expect(overview.getByRole('link', { name: 'Cahier des charges fournisseur' })).toBeVisible();
  });

  await test.step('recherche globale : raccourci, résultats, filtre par type, ouverture directe', async () => {
    await goto(page, '#/');
    await page.keyboard.press('/');
    await expect(page.getByRole('searchbox', { name: 'Recherche globale dans ProjetFlow' })).toBeFocused();
    await page.keyboard.type('fournisseur');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Recherche' })).toBeVisible();
    const result = page.locator('.search-result', { hasText: 'Cahier des charges fournisseur' });
    await expect(result).toBeVisible();
    await expect(result.locator('mark')).toHaveText(/fournisseur/i);
    await expect(result).toContainText('Document');
    await page.getByRole('checkbox', { name: /Tâche/ }).check();
    await expect(page.locator('[data-role="empty"]')).toBeVisible();
    await page.getByRole('button', { name: 'Tous les types' }).click();
    await page.locator('.search-result a', { hasText: 'Cahier des charges fournisseur' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cahier des charges fournisseur');
  });

  await test.step('profil Utilisateur : menu restreint et route d’administration refusée', async () => {
    await page.getByRole('button', { name: 'Profil' }).click();
    await page.getByRole('menuitemradio', { name: 'Utilisateur' }).click();
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link', { name: 'Méthodes', exact: true })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Taxonomie des méthodes', exact: true })).toBeHidden();
    await expect(nav.getByRole('link', { name: 'Utilisateurs', exact: true })).toBeHidden();
    await goto(page, '#/parametres/methodes');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenue dans ProjetFlow');
  });

  await test.step('mobile 360 px : menu repliable, recherche et cloche accessibles, aucun débordement', async () => {
    await page.setViewportSize({ width: 360, height: 800 });
    await goto(page, '#/');
    const toggle = page.getByRole('button', { name: 'Menu' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('link', { name: 'Méthodes', exact: true })).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: 'Méthodes', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('searchbox', { name: 'Recherche globale dans ProjetFlow' })).toBeVisible();
    for (const hash of ['#/', '#/recherche?q=fournisseur', '#/notifications', '#/methodes']) {
      await goto(page, hash);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await horizontalOverflow(page), hash).toBe(0);
    }
  });

  await test.step('mode sombre et contraste élevé : pages lisibles', async () => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await goto(page, '#/recherche?q=fournisseur');
    await expect(page.locator('.search-result').first()).toBeVisible();
    await page.emulateMedia({ colorScheme: 'light', contrast: 'more' });
    await goto(page, '#/notifications');
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(prefers-contrast: more)').matches)).toBe(true);
    await page.emulateMedia({ colorScheme: 'light', contrast: 'no-preference' });
  });

  expect(problems).toEqual([]);
});
