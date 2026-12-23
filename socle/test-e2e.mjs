// Parcours de conformité R1–R9. Le sélecteur de dossier et les autorisations sont simulés
// (stockage privé du navigateur), car ils ne peuvent pas être pilotés automatiquement.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const captures = process.env.CAPTURES;
const html = await readFile(new URL('application.html', import.meta.url), 'utf8');
const serveur = createServer((_, r) => r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html)).listen(0);
const url = `http://localhost:${serveur.address().port}/`;
const nav = await chromium.launch();
const erreurs = [];
const ok = (m) => console.log('ok ', m);
const MDP = 'phrase-de-passe-demo';

const simulation = () => {
  window.demandes = [];
  window.showDirectoryPicker = async () => {
    window.demandes.push('picker');
    const racine = await navigator.storage.getDirectory();
    return racine.getDirectoryHandle(localStorage.getItem('cible') || 'onedrive', { create: true });
  };
  const P = FileSystemHandle.prototype;
  P.queryPermission = async () => (localStorage.getItem('perm') === 'prompt' && !window.accorde ? 'prompt' : 'granted');
  P.requestPermission = async () => { window.demandes.push('permission'); window.accorde = true; return 'granted'; };
};
const poste = async () => {
  const c = await nav.newContext({ viewport: { width: 1200, height: 800 } });
  await c.addInitScript(simulation);
  const p = await c.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  return p;
};
const lire = (p, nom, dossier = 'onedrive') => p.evaluate(async ([n, d]) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(d);
  return JSON.parse(await (await (await dir.getFileHandle(n)).getFile()).text());
}, [nom, dossier]);
const bouton = (p, nom) => p.getByRole('button', { name: nom });
const profil = async (p, nom) => { await bouton(p, /^Profil :/).click(); await p.locator('.profbtn').getByRole('button', { name: nom }).click(); };
const saisirConnexion = async (p, login, mdp, valider) => {
  await p.getByLabel('Identifiant *').fill(login);
  await p.getByLabel('Mot de passe *').fill(mdp);
  await bouton(p, valider).click();
};

try {
  const local = await poste();
  await local.goto('file://' + resolve('socle/application.html'));
  await local.getByRole('heading', { name: 'Valider l’accès aux données' }).waitFor();
  assert.deepEqual(await local.evaluate(() => window.demandes), []);
  ok('R1/R7 ouverture en file://, modale avant toute demande au navigateur');

  const a = await poste();
  await a.goto(url);
  await a.getByRole('heading', { name: 'Valider l’accès aux données' }).waitFor();
  await bouton(a, 'Plus tard').click();
  await a.getByRole('status').getByText('Données non configurées, contactez l’administrateur.').waitFor();
  assert.equal(await bouton(a, /Sélectionner le dossier/).count(), 0);
  ok('sans dossier : message pour le profil Utilisateur, sans bouton de sélection');

  await profil(a, 'Administrateur');
  await bouton(a, 'Sélectionner le dossier (administrateur)').click();
  await a.getByRole('heading', { name: 'Créer le premier administrateur' }).waitFor();
  await a.getByLabel('Identifiant *').fill('admin');
  await a.getByLabel('Nom affiché *').fill('Admin Démo');
  await a.getByLabel('Mot de passe *', { exact: true }).fill(MDP);
  await a.getByLabel('Confirmer le mot de passe *').fill(MDP);
  await bouton(a, 'Initialiser').click();
  await bouton(a, /^Profil : Administrateur/).waitFor();
  for (const n of ['users.json', 'rights.json', 'items.json']) {
    const f = await lire(a, n);
    assert.deepEqual([f.version, typeof f.updatedAt, Array.isArray(f.data)], [1, 'string', true], n);
  }
  const users = await lire(a, 'users.json');
  assert.ok(!JSON.stringify(users).includes(MDP) && users.data[0].hash && users.data[0].salt);
  ok('R2/R8 premier administrateur, trois fichiers JSON au bon format, aucun mot de passe en clair');

  const cles = await a.evaluate(() => new Promise((res) => {
    const q = indexedDB.open('socle_html');
    q.onsuccess = () => { const k = q.result.transaction('settings').objectStore('settings').getAllKeys(); k.onsuccess = () => res([[...q.result.objectStoreNames], k.result]); };
  }));
  assert.deepEqual(cles, [['settings'], ['dataDirHandle']]);
  ok('R8 IndexedDB : store « settings », clé « dataDirHandle »');

  // Comptes et droits
  await bouton(a, 'Comptes').click();
  await bouton(a, 'Nouveau compte').click();
  await a.getByLabel('Identifiant *').fill('gest');
  await a.getByLabel('Nom affiché *').fill('Gest Démo');
  await a.getByLabel('Mot de passe temporaire *').fill(MDP);
  await bouton(a, 'Créer').click();
  await a.getByRole('cell', { name: 'gest', exact: true }).waitFor();

  await a.reload();
  await bouton(a, /^Profil : Utilisateur/).waitFor();
  await a.getByRole('heading', { name: 'Éléments' }).waitFor();
  assert.deepEqual(await a.evaluate(() => window.demandes), []);
  assert.equal(await bouton(a, 'Nouvel élément').count(), 0);
  ok('R4 rechargement : profil Utilisateur, lecture seule, aucune demande si déjà autorisé');

  await profil(a, 'Gestionnaire');
  await saisirConnexion(a, 'gest', 'mauvais-mot-de-passe', 'Se connecter');
  await a.getByText('Identifiants incorrects.').waitFor();
  await a.waitForTimeout(1200);
  await saisirConnexion(a, 'gest', MDP, 'Se connecter');
  await a.getByLabel('Nouveau mot de passe *').fill(MDP + '-2');
  await a.getByLabel('Confirmer *').fill(MDP + '-2');
  await bouton(a, 'Enregistrer').click();
  await a.getByText('Mot de passe modifié.').waitFor();
  ok('R5/R6 connexion gestionnaire : refus puis accès, mot de passe temporaire remplacé');

  await bouton(a, 'Nouvel élément').click();
  await a.getByLabel('Titre *').fill('Premier élément');
  await bouton(a, 'Enregistrer').click();
  await a.getByRole('cell', { name: 'Premier élément', exact: true }).waitFor();

  await bouton(a, 'Droits').click();
  const actives = await a.locator('table input:not([disabled])').count();
  assert.equal(actives, 1);
  await a.getByLabel('Utilisateur : Consulter et exporter les éléments').uncheck();
  await bouton(a, 'Enregistrer les droits').click();
  await a.getByText('Droits enregistrés.').waitFor();
  if (captures) await a.screenshot({ path: `${captures}/socle-droits.png` });
  await bouton(a, 'Déconnexion').click();
  await a.getByText('Votre profil ne donne accès à aucune donnée.').waitFor();
  assert.equal(await a.getByRole('cell', { name: 'Premier élément', exact: true }).count(), 0);
  ok('droits : le gestionnaire règle le seul droit de son périmètre, appliqué à l’utilisateur');

  // Conflit : le fichier change après son chargement
  await profil(a, 'Gestionnaire');
  await saisirConnexion(a, 'gest', MDP + '-2', 'Se connecter');
  await bouton(a, 'Éléments').click();
  await a.waitForTimeout(50);
  await a.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('onedrive');
    const h = await d.getFileHandle('items.json');
    const t = await (await h.getFile()).text();
    const w = await h.createWritable();
    await w.write(t.replace('Premier élément', 'Modifié ailleurs'));
    await w.close();
  });
  await bouton(a, 'Nouvel élément').click();
  await a.getByLabel('Titre *').fill('Ne doit pas écraser');
  await bouton(a, 'Enregistrer').click();
  await a.getByRole('heading', { name: 'Conflit de synchronisation' }).waitFor();
  await bouton(a, 'Recharger les données').click();
  await a.getByRole('cell', { name: 'Modifié ailleurs', exact: true }).waitFor();
  assert.ok(!JSON.stringify(await lire(a, 'items.json')).includes('Ne doit pas'));
  ok('conflit détecté, rien d’écrasé, rechargement proposé');

  await a.evaluate(() => localStorage.setItem('perm', 'prompt'));
  await a.reload();
  await a.getByRole('heading', { name: 'Accès aux données' }).waitFor();
  assert.deepEqual(await a.evaluate(() => window.demandes), []);
  await bouton(a, 'Autoriser l’accès aux données').last().click();
  await a.getByText('Base connectée.').waitFor();
  assert.deepEqual(await a.evaluate(() => window.demandes), ['permission']);
  ok('R7 autorisation demandée seulement après validation dans la modale');

  assert.equal(await a.evaluate(() => document.querySelectorAll('img, [src], link[href]').length), 0);
  ok('R9 aucune image ni ressource externe');

  // Nouveau poste (IndexedDB vide) sur une base existante, puis base au format précédent
  await a.evaluate(() => localStorage.removeItem('perm'));
  const autre = await a.context().newPage();
  autre.on('pageerror', (e) => erreurs.push(e.message));
  await autre.goto(url);
  await autre.evaluate(async () => {
    await new Promise((res) => { const q = indexedDB.deleteDatabase('socle_html'); q.onsuccess = q.onblocked = res; });
    // Ancienne base : mêmes comptes, anciens emplacements.
    const racine = await navigator.storage.getDirectory();
    const lireJson = async (d, n) => JSON.parse(await (await (await d.getFileHandle(n)).getFile()).text());
    const users = await lireJson(await racine.getDirectoryHandle('onedrive'), 'users.json');
    const ancien = await racine.getDirectoryHandle('ancien', { create: true });
    const ecrire = async (dossier, n, o) => { const d = await ancien.getDirectoryHandle(dossier, { create: true }); const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(JSON.stringify(o)); await w.close(); };
    await ecrire('security', 'accounts.json', { revision: 1, accounts: users.data });
    await ecrire('business', 'items.json', { revision: 1, items: [{ id: 'x', title: 'Élément historique', status: 'ACTIVE' }] });
    localStorage.setItem('cible', 'ancien');
  });
  await autre.reload();
  await bouton(autre, 'Sélectionner le dossier (administrateur)').click();
  await autre.getByRole('heading', { name: 'Authentification administrateur' }).waitFor();
  await saisirConnexion(autre, 'admin', MDP, 'Connecter');
  await bouton(autre, /^Profil : Administrateur/).waitFor();
  assert.equal((await lire(autre, 'items.json', 'ancien')).data[0].title, 'Élément historique');
  ok('nouveau poste : sélection par la modale ; base de la version 1 convertie');

  await bouton(autre, 'Données').click();
  await bouton(autre, 'Créer une sauvegarde').click();
  await autre.getByText(/Sauvegarde créée/).waitFor();
  await bouton(autre, 'Audit').click();
  await autre.getByText('chaîne d’empreintes cohérente').waitFor();
  if (captures) await autre.screenshot({ path: `${captures}/socle-audit.png` });
  ok('sauvegarde et journal d’audit conservés');

  assert.deepEqual(erreurs, []);
  ok('aucune erreur dans la console');
} finally {
  if (erreurs.length) console.log('Erreurs :', erreurs);
  await nav.close();
  serveur.close();
}
