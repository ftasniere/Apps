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

  const routes = [
    '#/',
    '#/projets',
    projectHash,
    '#/parametres',
    '#/parametres/planning',
    '#/portefeuille',
    '#/risques',
    '#/decisions',
    '#/rapports',
    '#/utilisateurs',
  ];
  const overflowing = [];
  for (const hash of routes) {
    await page.evaluate((h) => (location.hash = h), hash);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const overflow = await horizontalOverflow(page);
    if (overflow > 0) overflowing.push(`${hash} (+${overflow} px)`);
  }
  expect(overflowing, 'routes qui débordent à 360 px').toEqual([]);
  expect(problems).toEqual([]);
});
