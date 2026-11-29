import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import http from 'node:http';
import { readFile } from 'node:fs/promises';

const url = pathToFileURL(resolve('dist/projetflow.html')).href;

// L'API de dossiers (OPFS) est interdite en file:// : le test OneDrive sert le build en http://127.0.0.1 (contexte sûr).
let server;
let httpUrl;
test.beforeAll(async () => {
  server = http.createServer(async (_req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(await readFile(resolve('dist/projetflow.html')));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  httpUrl = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(() => new Promise((done) => server.close(done)));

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

test('OneDrive (dossier synchronisé) : sélection, consentement, écriture réelle via la vraie API de fichiers', async ({ context }) => {
  // Le sélecteur natif n'est pas pilotable : il est remplacé par un vrai dossier du navigateur (OPFS),
  // qui expose les mêmes FileSystemDirectoryHandle que le dossier OneDrive synchronisé.
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const watch = (page) => {
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));
  };
  const secret = `${crypto.randomUUID()}-Aa1`;

  const page = await context.newPage();
  watch(page);
  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();

  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  const indicator = page.locator('[data-role="sync-status"]');
  await expect(indicator).toContainText('À jour');

  const files = () =>
    page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const names = [];
      for await (const [name] of root.entries()) names.push(name);
      return names.sort();
    });
  expect((await files()).filter((n) => n.endsWith('.json'))).toHaveLength(20);

  // Nouvel onglet : le dossier est connu mais sans autorisation de session → fenêtre de consentement.
  const second = await context.newPage();
  watch(second);
  await second.goto(httpUrl);
  const consent = second.getByRole('dialog', { name: 'Accès aux données OneDrive' });
  await expect(consent).toContainText(
    'L’application doit accéder au dossier OneDrive afin de lire et enregistrer les données de gestion de projets. Souhaitez-vous autoriser cet accès ?',
  );
  await consent.getByRole('button', { name: 'Mémoriser cette autorisation' }).click();
  await expect(second.locator('[data-role="sync-status"]')).toContainText('À jour');

  // Décision mémorisée : plus de fenêtre au rechargement.
  await second.reload();
  await expect(second.locator('[data-role="sync-status"]')).toContainText('À jour');
  await expect(second.getByRole('dialog')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Projets (vrai navigateur) : création, liste, recherche, fiche à onglets et export, sans erreur console', async ({ context }) => {
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const secret = `${crypto.randomUUID()}-Aa1`;

  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  await expect(page.locator('[data-role="sync-status"]')).toContainText('À jour');

  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('link', { name: 'Nouveau projet' }).click();
  await page.getByRole('button', { name: 'Ajouter une personne' }).click();
  const person = page.getByRole('dialog', { name: 'Ajouter une personne' });
  await person.getByLabel(/^Nom affiché/).fill('Alex Exemple');
  await person.getByRole('button', { name: 'Ajouter' }).click();
  await expect(person).toBeHidden(); // la modale rend la page inerte tant qu'elle est ouverte
  await page.getByLabel(/^Nom du projet/).fill('Refonte du portail');
  await page.getByLabel(/^Chef de projet/).selectOption({ label: 'Alex Exemple' });
  await page.getByLabel('Budget prévu').fill('12 500,00');
  await page.getByRole('button', { name: 'Créer le projet' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Refonte du portail' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(12);
  await page.getByRole('tab', { name: 'Budget' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Budget' })).toContainText('12');

  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await expect(page.getByRole('row', { name: /Refonte du portail/ })).toBeVisible();
  await page.getByLabel(/^Rechercher/).fill('inexistant');
  await expect(page.getByText('Aucun projet ne correspond')).toBeVisible();
  await page.getByLabel(/^Rechercher/).fill('refonte');
  await expect(page.getByRole('row', { name: /Refonte du portail/ })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter en CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^projets-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(problems).toEqual([]);
});

test('Planning (vrai navigateur) : tâches, dépendance, Gantt au clavier, Kanban par glisser-déposer, PERT', async ({ context }) => {
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const secret = `${crypto.randomUUID()}-Aa1`;

  // Administrateur, dossier de données, une personne et un projet
  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  await expect(page.locator('[data-role="sync-status"]')).toContainText('À jour');
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('link', { name: 'Nouveau projet' }).click();
  await page.getByRole('button', { name: 'Ajouter une personne' }).click();
  const person = page.getByRole('dialog', { name: 'Ajouter une personne' });
  await person.getByLabel(/^Nom affiché/).fill('Alex Exemple');
  await person.getByRole('button', { name: 'Ajouter' }).click();
  await expect(person).toBeHidden();
  await page.getByLabel(/^Nom du projet/).fill('Projet planning');
  await page.getByLabel(/^Chef de projet/).selectOption({ label: 'Alex Exemple' });
  await page.getByLabel('Début prévu').fill('2026-03-02');
  await page.getByLabel('Fin prévue').fill('2026-12-31');
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projet planning' })).toBeVisible();

  // Planning : tableau → deux tâches, la seconde dépend de la première
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('link', { name: 'Tableau des tâches' }).click();
  const addTask = async (name, duration, predecessor) => {
    await page.getByRole('button', { name: 'Nouvelle tâche' }).click();
    const dlg = page.getByRole('dialog', { name: 'Nouvelle tâche' });
    await dlg.getByLabel(/^Nom/).fill(name);
    await dlg.getByLabel(/^Durée/).fill(String(duration));
    if (predecessor) {
      await dlg.getByRole('button', { name: 'Ajouter une dépendance' }).click();
      await dlg.getByLabel('Prédécesseur').selectOption({ label: `Tâche : ${predecessor}` });
    }
    await dlg.getByRole('button', { name: 'Créer' }).click();
    await expect(dlg).toBeHidden();
  };
  await addTask('Analyse', 3);
  await addTask('Conception', 2, 'Analyse');
  await expect(page.getByRole('row', { name: /Conception/ })).toContainText('05/03/2026');
  await expect(page.getByRole('row', { name: /Analyse/ })).toContainText('critique');

  // Gantt : barres, dépendance, chemin critique, déplacement au clavier
  await page.getByRole('link', { name: 'Gantt', exact: true }).click();
  await expect(page.locator('.gantt-bar')).toHaveCount(2);
  await expect(page.locator('path.gantt-dep')).toHaveCount(1);
  await expect(page.locator('.gantt-bar--critical')).toHaveCount(2);
  const analysis = page.locator('.gantt-bar[aria-label*="Analyse"]');
  await analysis.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('.gantt-bar[aria-label*="Conception"]')).toHaveAttribute('aria-label', /6 mars 2026/);

  // Kanban : vrai glisser-déposer HTML5
  await page.getByRole('link', { name: 'Kanban', exact: true }).click();
  // Fenêtre assez haute pour que le geste n'entraîne aucun défilement entre l'appui et le déplacement (artefact d'automatisation).
  await page.setViewportSize({ width: 1280, height: 1600 });
  await expect(page.locator('.kanban-card')).toHaveCount(2);
  const card = page.locator('.kanban-card', { hasText: 'Analyse' });
  // On saisit la carte par sa marge (un <select> ne démarre pas un glisser-déposer natif).
  await card.dragTo(page.locator('.kanban-column[data-status="in_progress"]'), { sourcePosition: { x: 6, y: 6 } });
  await expect(page.locator('.kanban-column[data-status="in_progress"] .kanban-card', { hasText: 'Analyse' })).toBeVisible();
  await expect(page.locator('.kanban-column[data-status="in_progress"] [data-role="count"]')).toHaveText('1');

  // PERT et calendrier
  await page.getByRole('link', { name: 'PERT', exact: true }).click();
  await expect(page.locator('.pert-node')).toHaveCount(2);
  await page.getByRole('link', { name: 'Calendrier', exact: true }).click();
  // Le calendrier s'ouvre sur le mois courant : on revient au mois des tâches (mars 2026).
  for (let i = 0; i < 36 && !(await page.locator('.calendar__title').innerText()).includes('mars 2026'); i += 1)
    await page.getByRole('button', { name: 'Mois précédent' }).click();
  await expect(page.locator('.calendar__title')).toContainText('mars 2026');
  await expect(page.locator('.calendar__item').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('Gouvernance (vrai navigateur) : risque critique, alerte acquittée, décision figée, sans erreur console', async ({ context }) => {
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const secret = `${crypto.randomUUID()}-Aa1`;

  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  await expect(page.locator('[data-role="sync-status"]')).toContainText('À jour');
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('link', { name: 'Nouveau projet' }).click();
  await page.getByRole('button', { name: 'Ajouter une personne' }).click();
  const person = page.getByRole('dialog', { name: 'Ajouter une personne' });
  await person.getByLabel(/^Nom affiché/).fill('Alex Exemple');
  await person.getByRole('button', { name: 'Ajouter' }).click();
  await expect(person).toBeHidden();
  await page.getByLabel(/^Nom du projet/).fill('Projet gouvernance');
  await page.getByLabel(/^Chef de projet/).selectOption({ label: 'Alex Exemple' });
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projet gouvernance' })).toBeVisible();

  // Risque critique (5 × 5)
  await page.getByRole('tab', { name: 'Risques' }).click();
  await page.getByRole('link', { name: 'Registre des risques' }).click();
  await page.getByRole('button', { name: 'Nouveau risque' }).click();
  const risk = page.getByRole('dialog', { name: /Nouveau risque/ });
  await risk.getByLabel(/^Titre/).fill('Perte du fournisseur clé');
  await risk.getByLabel(/^Probabilité/).selectOption('5');
  await risk.getByLabel(/^Impact/).selectOption('5');
  await risk.getByRole('button', { name: 'Créer' }).click();
  await expect(page.locator('[data-risk]')).toContainText('Critique (25)');
  await page.getByRole('link', { name: 'Matrice', exact: true }).click();
  await expect(page.locator('[data-cell="5-5"]')).toContainText('Perte du fournisseur clé');

  // Alerte critique : acquittement motivé, alerte conservée
  await page.getByRole('link', { name: 'Alertes', exact: true }).click();
  await expect(page.locator('[data-role="alert-center"]')).toContainText('Alertes à traiter (1)');
  await page.getByRole('button', { name: /Acquitter l’alerte/ }).click();
  const ack = page.getByRole('dialog', { name: 'Acquitter l’alerte' });
  await ack.getByLabel(/^Motif/).fill('Traité au comité');
  await ack.getByRole('button', { name: 'Acquitter' }).click();
  await expect(page.locator('[data-role="alert-center"]')).toContainText('Alertes acquittées (1)');

  // Décision approuvée : figée
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page
    .getByRole('row', { name: /Projet gouvernance/ })
    .getByRole('link')
    .first()
    .click();
  await page.getByRole('tab', { name: 'Décisions' }).click();
  await page.getByRole('link', { name: 'Registre des décisions' }).click();
  await page.getByRole('button', { name: 'Nouvelle décision' }).click();
  const dec = page.getByRole('dialog', { name: /Nouvelle décision/ });
  await dec.getByLabel(/^Sujet/).fill('Choisir l’hébergeur');
  await dec.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('button', { name: 'Décider', exact: true }).click();
  const decide = page.getByRole('dialog', { name: /Décider/ });
  await decide.getByLabel(/^Issue/).selectOption('approved');
  await decide.getByLabel('Décision prise').fill('Hébergeur A');
  await decide.getByLabel('Décideur').selectOption({ label: 'Alex Exemple' });
  await decide.getByRole('button', { name: 'Enregistrer la décision' }).click();
  await expect(page.locator('[data-decision]')).toContainText('Figée');
  await expect(page.getByRole('button', { name: 'Modifier' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nouvelle version' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('Paramétrage (vrai navigateur) : aperçu puis application, champ personnalisé dans le formulaire, module désactivé', async ({
  context,
}) => {
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const secret = `${crypto.randomUUID()}-Aa1`;

  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  await expect(page.locator('[data-role="sync-status"]')).toContainText('À jour');

  // Paramètres généraux : l'aperçu précède toute écriture
  await page.getByRole('link', { name: 'Paramétrage', exact: true }).click();
  const general = page.getByRole('form', { name: 'Paramètres généraux' });
  await general.getByLabel('Nom de l’organisation').fill('Acme Conseil');
  await general.getByRole('button', { name: 'Prévisualiser' }).click();
  await expect(page.getByRole('region', { name: 'Aperçu des modifications' })).toContainText('name');
  await expect(page.locator('.brand')).not.toContainText('Acme Conseil');
  await page.getByRole('button', { name: 'Confirmer et appliquer' }).click();
  await expect(page.locator('.brand')).toContainText('Acme Conseil');

  // Module Gouvernance désactivé : le lien disparaît du menu
  await page.getByRole('tab', { name: 'Modules' }).click();
  await page.getByRole('button', { name: /Désactiver le module Gouvernance/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmer et appliquer' }).click();
  await expect(page.getByRole('link', { name: 'Alertes', exact: true })).toBeHidden();

  // Champ personnalisé conditionnel : visible dans le formulaire de projet
  await page.getByRole('link', { name: 'Champs personnalisés' }).click();
  await page.getByRole('button', { name: 'Nouveau champ' }).click();
  const builder = page.getByRole('dialog', { name: 'Nouveau champ personnalisé' });
  await builder.getByLabel('Libellé').fill('Justification');
  await builder.getByLabel('Clé technique').fill('justif');
  await builder.getByLabel('Visible seulement si : champ').selectOption('priority');
  await builder.getByLabel('Visible seulement si : valeur').fill('critical');
  await builder.getByLabel('Visible seulement si : opérateur').selectOption('eq');
  await builder.getByRole('button', { name: 'Créer le champ' }).click();
  await expect(page.getByRole('row', { name: /Justification/ })).toBeVisible();
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('link', { name: 'Nouveau projet' }).click();
  await expect(page.getByLabel('Justification')).toBeHidden();
  await page.getByLabel(/^Priorité/).selectOption('critical');
  await expect(page.getByLabel('Justification')).toBeVisible();
  expect(problems).toEqual([]);
});

test('Portefeuille (vrai navigateur) : portefeuille, rattachement, indicateurs, graphiques accessibles, rapport et export CSV', async ({
  context,
}) => {
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
  });
  const problems = [];
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const secret = `${crypto.randomUUID()}-Aa1`;

  await page.goto(httpUrl);
  await page.getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('menuitemradio', { name: 'Administrateur' }).click();
  const setup = page.getByRole('dialog', { name: /Première configuration/ });
  await setup.getByLabel('Identifiant').fill('admin.e2e');
  await setup.getByLabel('Nom affiché').fill('Administrateur (e2e)');
  await setup.getByLabel(/^Mot de passe/).fill(secret);
  await setup.getByLabel('Confirmer le mot de passe').fill(secret);
  await setup.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByRole('link', { name: 'Emplacement des données' }).click();
  await page.getByRole('button', { name: /Choisir le dossier OneDrive/ }).click();
  await expect(page.locator('[data-role="sync-status"]')).toContainText('À jour');
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('link', { name: 'Nouveau projet' }).click();
  await page.getByRole('button', { name: 'Ajouter une personne' }).click();
  const person = page.getByRole('dialog', { name: 'Ajouter une personne' });
  await person.getByLabel(/^Nom affiché/).fill('Alex Exemple');
  await person.getByRole('button', { name: 'Ajouter' }).click();
  await expect(person).toBeHidden();
  await page.getByLabel(/^Nom du projet/).fill('Projet portefeuille');
  await page.getByLabel(/^Chef de projet/).selectOption({ label: 'Alex Exemple' });
  await page.getByLabel('Budget prévu').fill('10 000,00');
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projet portefeuille' })).toBeVisible();

  // Portefeuille et rattachement
  await page.getByRole('link', { name: 'Portefeuille', exact: true }).first().click();
  await page.getByRole('link', { name: 'Portefeuilles', exact: true }).click();
  await page.getByRole('button', { name: 'Nouveau portefeuille' }).click();
  const create = page.getByRole('dialog', { name: 'Nouveau portefeuille' });
  await create.getByLabel(/^Nom/).fill('Transformation');
  await create.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Transformation' }).click();
  await page.getByRole('button', { name: 'Rattacher un projet' }).click();
  const link = page.getByRole('dialog', { name: 'Rattacher un projet' });
  await link.getByLabel(/^Projet/).selectOption({ index: 1 });
  await link.getByRole('button', { name: 'Rattacher' }).click();
  await expect(page.getByRole('table', { name: 'Projets rattachés' })).toContainText('Projet portefeuille');

  // Tableau de bord : indicateurs et graphique SVG accessible
  await page.locator('main').getByRole('link', { name: 'Tableau de bord', exact: true }).click();
  await expect(page.locator('[data-kpi="total"] .kpi__value')).toHaveText('1');
  const chart = page.locator('figure[data-chart="Projets par statut"]');
  await expect(chart.locator('svg[role="img"]')).toBeVisible();
  await chart.locator('.chart__bar').first().focus();
  await expect(chart.locator('.chart__bar').first()).toBeFocused();

  // Rapport et export CSV (téléchargement réel)
  await page.locator('main').getByRole('link', { name: 'Rapports', exact: true }).click();
  await expect(page.locator('article[data-report="progress"]')).toContainText('Projet portefeuille');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter en CSV/ }).click();
  expect((await download).suggestedFilename()).toMatch(/^rapport-progress-.*\.csv$/);
  const pdf = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter en PDF/ }).click();
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);
  expect(problems).toEqual([]);
});
