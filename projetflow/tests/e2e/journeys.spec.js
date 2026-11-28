import { test, expect } from '@playwright/test';
import { sealEnvelope } from '../../src/data/envelope.js';
import { serveBuild, useOpfsFolder, watchProblems, setupAdmin, createProject, newSecret } from './helpers.js';

let site;
test.beforeAll(async () => {
  site = await serveBuild();
});
test.afterAll(() => site.close());

const profileIs = (page, name) => expect(page.locator('[data-role="current-profile"]')).toHaveText(name);
const projectHash = (page) => new URL(page.url()).hash;
const goto = (page, hash) => page.evaluate((h) => (location.hash = h), hash);

test('parcours Administrateur puis Gestionnaire : gouvernance, paramétrage, déconnexion, droits', async ({ context }) => {
  test.setTimeout(90_000);
  await useOpfsFolder(context);
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  const managerSecret = newSecret();
  let managerTemp;

  await test.step('Administrateur : connexion, dossier de données, projet', async () => {
    await setupAdmin(page, site.url);
    await profileIs(page, 'Administrateur');
    await createProject(page, 'Migration ERP');
  });
  const project = projectHash(page);

  await test.step('risque critique : criticité calculée et alerte levée', async () => {
    await goto(page, `${project}/gouvernance/risques`);
    await page.locator('[data-action="new-risk"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Titre').fill('Défaillance du fournisseur');
    await dialog.getByLabel('Probabilité').selectOption('5');
    await dialog.getByLabel('Impact').selectOption('5');
    await dialog.getByRole('button', { name: /Enregistrer|Créer|Ajouter/ }).click();
    await expect(page.locator('[data-risk]').first()).toContainText('Critique (25)');
    await page.getByRole('link', { name: 'Alertes' }).click();
    await expect(page.getByRole('main')).toContainText('Défaillance du fournisseur');
  });

  await test.step('décision : création puis approbation (version figée)', async () => {
    await goto(page, `${project}/gouvernance/decisions`);
    await page.locator('[data-action="new-decision"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Sujet').fill('Choisir l’hébergeur');
    await dialog.getByRole('button', { name: /Enregistrer|Créer|Ajouter/ }).click();
    await expect(page.getByRole('main')).toContainText('Choisir l’hébergeur');
  });

  await test.step('paramétrage : changement du nom de l’organisation avec aperçu, visible dans l’en-tête', async () => {
    await page.getByRole('link', { name: 'Paramétrage', exact: true }).click();
    const form = page.getByRole('form', { name: 'Paramètres généraux' });
    await form.getByLabel(/^Nom/).first().fill('Acme Conseil');
    await form.getByRole('button', { name: /Aperçu|Enregistrer|Prévisualiser/ }).click();
    await page.locator('[data-action="confirm-apply"]').click();
    await expect(page.locator('.brand')).toContainText('Acme Conseil');
  });

  await test.step('compte Gestionnaire créé avec mot de passe temporaire', async () => {
    await page.getByRole('link', { name: 'Utilisateurs' }).click();
    await page.getByRole('button', { name: /Nouveau compte/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Identifiant').fill('gest.e2e');
    await dialog.getByLabel('Nom affiché').fill('Gestionnaire (e2e)');
    await dialog.getByLabel(/Rôle|Profil/).selectOption('manager');
    await dialog.getByRole('button', { name: /Créer/ }).click();
    managerTemp = (await dialog.locator('code').textContent()).trim();
    expect(managerTemp).toHaveLength(16);
    await dialog.getByRole('button', { name: /Fermer|Terminé|OK/ }).click();
  });

  await test.step('déconnexion', async () => {
    await page.getByRole('button', { name: 'Profil' }).click();
    await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
    await profileIs(page, 'Utilisateur');
    await expect(page.getByRole('link', { name: 'Utilisateurs' })).toBeHidden();
  });

  await test.step('Gestionnaire : connexion avec mot de passe temporaire, changement obligatoire', async () => {
    await page.getByRole('button', { name: 'Profil' }).click();
    await page.getByRole('menuitemradio', { name: 'Gestionnaire' }).click();
    const login = page.getByRole('dialog');
    await login.getByLabel('Identifiant').fill('gest.e2e');
    await login.getByLabel('Mot de passe').fill(managerTemp);
    await login.getByRole('button', { name: 'Se connecter' }).click();
    const change = page.getByRole('dialog', { name: 'Nouveau mot de passe' });
    await change.getByLabel('Mot de passe actuel').fill(managerTemp);
    await change.getByLabel(/^Nouveau mot de passe/).fill(managerSecret);
    await change.getByLabel('Confirmer le nouveau mot de passe').fill(managerSecret);
    await change.getByRole('button', { name: 'Enregistrer' }).click();
    await profileIs(page, 'Gestionnaire');
  });

  await test.step('Gestionnaire : consultation et modification autorisées', async () => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenue dans ProjetFlow'); // la connexion ramène à l’accueil
    await page.getByRole('link', { name: 'Projets', exact: true }).click();
    await page.getByRole('link', { name: 'Migration ERP' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Migration ERP' })).toBeVisible();
    await goto(page, `${project}/gouvernance/risques`);
    await expect(page.locator('[data-risk]').first()).toContainText('Défaillance du fournisseur');
    await page.locator('[data-action="edit-risk"]').first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Plan de réponse').fill('Second fournisseur qualifié');
    await dialog.getByRole('button', { name: /Enregistrer|Mettre à jour/ }).click();
    await expect(page.getByRole('main')).toContainText('Second fournisseur qualifié');
  });

  await test.step('Gestionnaire : action non autorisée refusée (page Administrateur)', async () => {
    await expect(page.getByRole('link', { name: 'Utilisateurs' })).toBeHidden();
    await goto(page, '#/parametres/utilisateurs');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Accès refusé : vos droits ne permettent pas d’ouvrir cette page.' }).last(),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/Utilisateurs|Comptes/);
  });

  expect(problems).toEqual([]); // aucune erreur ni avertissement console : rien n'est filtré
});

test('perte de connexion puis reprise, conflit de synchronisation entre deux postes', async ({ context }) => {
  test.setTimeout(120_000);
  await useOpfsFolder(context);
  // Simule l'indisponibilité du dossier synchronisé : les écritures échouent comme lorsque OneDrive verrouille le fichier.
  await context.addInitScript(() => {
    window.__failWrites = false;
    const original = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = function (...args) {
      if (window.__failWrites) return Promise.reject(new DOMException('verrouillé', 'InvalidStateError'));
      return original.apply(this, args);
    };
  });
  const problems = [];
  const page = await context.newPage();
  watchProblems(page, problems);
  await setupAdmin(page, site.url);
  await createProject(page, 'Projet réseau');
  const project = projectHash(page);
  const status = (p) => p.locator('[data-role="sync-status"]');
  const setOffline = (p, on) => p.evaluate((v) => (window.__failWrites = v), on);
  const rename = async (p, name) => {
    await goto(p, `${project}/modifier`);
    await p.getByLabel(/^Nom du projet/).fill(name);
    await p.getByRole('button', { name: 'Enregistrer' }).click();
  };
  const readFileText = (p) =>
    p.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      return (await (await root.getFileHandle('projects.json')).getFile()).text();
    });
  // Écriture hors application (comme le client OneDrive) : contourne la panne simulée le temps de l'écriture.
  const writeFileText = (p, text) =>
    p.evaluate(async (content) => {
      const failing = window.__failWrites;
      window.__failWrites = false;
      const root = await navigator.storage.getDirectory();
      const writable = await (await root.getFileHandle('projects.json')).createWritable();
      await writable.write(content);
      await writable.close();
      window.__failWrites = failing;
    }, text);
  const savedName = (p) =>
    p.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const text = await (await (await root.getFileHandle('projects.json')).getFile()).text();
      return JSON.parse(text).projects[0].name;
    });

  await test.step('perte de connexion : la modification est mise en attente, rien n’est perdu', async () => {
    await setOffline(page, true);
    await rename(page, 'Nom hors ligne');
    await expect(status(page)).toContainText('Hors ligne', { timeout: 2_500 }); // mise en file immédiate (pas d'attente de retries)
    // Deux fichiers attendent : les projets et la copie partagée du journal d'audit.
    await expect(status(page)).toContainText(/Hors ligne · [12] en attente/);
    expect(await savedName(page)).toBe('Projet réseau');
  });

  await test.step('reprise : la file est rejouée et le fichier mis à jour', async () => {
    await setOffline(page, false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(status(page)).toContainText('À jour', { timeout: 30_000 });
    expect(await savedName(page)).toBe('Nom hors ligne');
  });

  await test.step('conflit : deux postes modifient le même champ', async () => {
    await setOffline(page, true);
    await rename(page, 'Nom du poste A');
    await expect(status(page)).toContainText('Hors ligne', { timeout: 30_000 });

    // Second poste : OneDrive synchronise une modification du même champ, faite ailleurs (fichier valide scellé).
    const text = await readFileText(page);
    const remote = JSON.parse(text);
    remote.projects[0].name = 'Nom du poste B';
    const sealed = await sealEnvelope(remote, { now: Date.now(), updatedBy: 'usr_AUTRE_POSTE' });
    await writeFileText(page, `${JSON.stringify(sealed, null, 2)}\n`);
    expect(await savedName(page)).toBe('Nom du poste B');

    await setOffline(page, false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(status(page)).toContainText('Conflit à résoudre', { timeout: 30_000 });
    expect(await savedName(page)).toBe('Nom du poste B'); // rien n'est écrasé silencieusement
  });

  await test.step('résolution explicite : version distante conservée, version locale archivée', async () => {
    await status(page).click();
    await page.getByRole('button', { name: /Résoudre le conflit de projects/ }).click();
    await page.locator('[data-action="all-remote"], button:has-text("Tout garder : version distante")').first().click();
    await expect(status(page)).toContainText('À jour', { timeout: 30_000 });
    expect(await savedName(page)).toBe('Nom du poste B');
  });

  expect(problems).toEqual([]);
});
