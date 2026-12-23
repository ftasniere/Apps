// Essai de bout en bout : chargement en file://, puis parcours complet sur le stockage privé du navigateur (OPFS),
// servi en local parce que l'OPFS est inaccessible en file://.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const captures = process.env.CAPTURES;
const page = await readFile('dist/index.html');
const serveur = createServer((_, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(page)).listen(0);
const url = `http://localhost:${serveur.address().port}/?opfs`;
const nav = await chromium.launch();
const erreurs = [];
const surveiller = (p) => {
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
};

try {
  const local = await nav.newPage();
  surveiller(local);
  await local.goto('file://' + resolve('dist/index.html'));
  await local.getByRole('button', { name: 'Choisir le dossier de données…' }).waitFor();
  console.log('ok  chargement en file://');

  const contexte = await nav.newContext({ viewport: { width: 1200, height: 800 } });
  const ouvrir = async (nom) => {
    const p = await contexte.newPage();
    surveiller(p);
    await p.goto(url);
    await p.getByRole('button', { name: 'Choisir le dossier de données…' }).click();
    await p.getByLabel('Nom de ce poste').fill(nom);
    await p.getByLabel('Mot de passe du prototype').fill('demonstration');
    await p.getByRole('button', { name: /^(Ouvrir|Initialiser le dépôt)$/ }).click();
    await p.getByRole('button', { name: /FIC-000001/ }).waitFor({ timeout: 30_000 });
    return p;
  };
  const a = await ouvrir('Poste A');
  const b = await ouvrir('Poste B');
  console.log('ok  initialisation puis ouverture par une seconde session');

  // Attente du verrou raccourcie : les deux onglets partagent le même stockage, sans délai de visibilité.
  await a.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('parametres', { create: true });
    const objet = '{"delai":1500,"marge":700}';
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(objet)))]
      .map((o) => o.toString(16).padStart(2, '0')).join('');
    const w = await (await d.getFileHandle('verrou-1.json', { create: true })).createWritable();
    await w.write(objet.slice(0, -1) + `,"empreinte":"${h}"}`);
    await w.close();
  });
  await a.close();
  await b.close();
  const x = await ouvrir('Poste A');
  const y = await ouvrir('Poste B');

  for (const p of [x, y]) await p.getByRole('button', { name: /FIC-000001/ }).click();
  await x.getByRole('button', { name: 'Modifier' }).click();
  await x.getByText('Vous détenez le verrou.').waitFor();
  await y.getByRole('button', { name: 'Modifier' }).click();
  await y.getByText('Fiche verrouillée par Poste A').waitFor();
  console.log('ok  verrou détenu par A, refusé à B');

  assert.equal(await x.getByLabel('Courriel (chiffré)').inputValue(), 'contact1@exemple.fr');
  await x.getByLabel('Titre').fill('Titre modifié par A');
  if (captures) await x.screenshot({ path: `${captures}/fiche.png` });
  await x.getByRole('button', { name: 'Enregistrer' }).click();
  await x.getByText('Enregistré, aucun conflit.').waitFor();
  console.log('ok  enregistrement d’une nouvelle version');

  // Conflit forcé : B saisit sans verrou concurrent, A publie directement entre-temps.
  for (const p of [x, y]) await p.getByRole('button', { name: /FIC-000002/ }).click();
  await y.getByRole('button', { name: 'Modifier' }).click();
  await y.getByText('Vous détenez le verrou.').waitFor();
  await y.getByLabel('Titre').fill('Saisie de B');
  await y.evaluate(() => {
    // Le verrou de B est effacé pour simuler son expiration.
    return navigator.storage.getDirectory().then((r) => r.getDirectoryHandle('verrous'))
      .then((d) => d.removeEntry('FIC-000002', { recursive: true }));
  });
  await x.getByRole('button', { name: 'Modifier' }).click();
  await x.getByText('Vous détenez le verrou.').waitFor();
  await x.getByLabel('Titre').fill('Saisie de A');
  await x.getByRole('button', { name: 'Enregistrer' }).click();
  await x.getByText('Enregistré, aucun conflit.').waitFor();
  await y.getByRole('button', { name: 'Enregistrer' }).click();
  await y.getByRole('heading', { name: 'Conflit de modification' }).waitFor();
  if (captures) await y.screenshot({ path: `${captures}/conflit.png` });
  await y.getByRole('button', { name: 'Enregistrer la version fusionnée' }).click();
  await y.getByText('Conflit résolu.').waitFor();
  assert.equal(await y.getByLabel('Titre').inputValue(), 'Saisie de B');
  console.log('ok  conflit détecté, saisie conservée, résolution');

  // Campagne : deux participants et un coordinateur.
  const coordinateur = await ouvrir('Coordinateur');
  for (const p of [x, y, coordinateur]) await p.getByRole('button', { name: 'Diagnostic' }).click();
  for (const p of [x, y]) {
    await p.getByRole('button', { name: 'Participer' }).click();
    await p.getByText('Participant prêt').waitFor();
  }
  const c = coordinateur;
  await c.getByLabel('Nombre d’essais').fill('3');
  const essai = async (bouton, attendu) => {
    await c.getByRole('button', { name: bouton }).click();
    await c.getByText(`${attendu} : terminé`).waitFor({ timeout: 90_000 });
    console.log(`ok  campagne : ${attendu}`);
  };
  await essai('a. Mesurer la visibilité', 'Délai de visibilité');
  await essai('b. Essayer les verrous', 'Verrous');
  await essai('c. Écritures concurrentes', 'Écritures concurrentes');
  await essai('Vérifier fichiers et chiffrement', 'Fichiers et chiffrement');
  await c.getByLabel('Nombre de fiches').fill('50');
  await essai('Générer', 'Génération de 50 fiches');
  await essai('Mesurer la lecture', 'Lecture de 50 fiches');
  const telechargement = c.waitForEvent('download');
  await c.getByRole('button', { name: 'Produire le rapport' }).click();
  const texte = await readFile(await (await telechargement).path(), 'utf8');
  console.log(texte.slice(texte.indexOf('## Mesures')));
  if (captures) await c.screenshot({ path: `${captures}/diagnostic.png` });
  assert.deepEqual(erreurs, []);
  console.log('ok  aucune erreur dans la console');
} finally {
  if (erreurs.length) console.log('Erreurs :', erreurs);
  await nav.close();
  serveur.close();
}
