import { test, expect } from '@playwright/test';
import { serveBuild, useOpfsFolder, watchProblems, setupAdmin, createProject, horizontalOverflow } from './helpers.js';

let site;
test.beforeAll(async () => {
  site = await serveBuild();
});
test.afterAll(() => site.close());

test('mobile (360 px) : aucune page principale ne déborde horizontalement', async ({ context }) => {
  await useOpfsFolder(context);
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  await page.setViewportSize({ width: 360, height: 740 });
  await setupAdmin(page, site.url);
  await createProject(page);
  const projectHash = new URL(page.url()).hash;

  // Uniquement des routes qui existent (src/app.js) : une route inconnue afficherait la page « introuvable », sans rien mesurer d'utile.
  const routes = [
    '#/',
    '#/projets',
    '#/projets/tableau-de-bord',
    projectHash,
    `${projectHash}/planning/gantt`,
    `${projectHash}/planning/kanban`,
    `${projectHash}/planning/tableau`,
    `${projectHash}/gouvernance/risques`,
    `${projectHash}/gouvernance/decisions`,
    '#/documents',
    '#/documents/recherche',
    '#/documents/nouveau',
    '#/documents/modeles',
    '#/documents/diffusion',
    `${projectHash}/documents`,
    '#/parametres/documents',
    '#/parametres',
    '#/parametres/planning',
    '#/parametres/utilisateurs',
    '#/portefeuille',
    '#/rapports',
  ];
  const overflowing = [];
  for (const hash of routes) {
    await page.evaluate((h) => (location.hash = h), hash);
    const heading = page.getByRole('heading', { level: 1 }).first();
    await expect(heading).toBeVisible();
    await expect(heading, `${hash} : la route doit exister`).not.toHaveText('Page introuvable');
    const overflow = await horizontalOverflow(page);
    if (overflow > 0) overflowing.push(`${hash} (+${overflow} px)`);
  }
  expect(overflowing, 'routes qui débordent à 360 px').toEqual([]);
  expect(problems).toEqual([]);
});
