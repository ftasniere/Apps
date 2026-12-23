/** Essais réalisables depuis un seul poste. */
import type { Fs } from '../depot/fs';
import { aleatoire, ecrireScelle, lireScelle, parLots } from '../depot/outils';
import { charger, idFiche, publier } from '../depot/versions';
import { chiffrer, dechiffrer } from '../depot/chiffrement';
import { prefixer } from './campagne';

export type Resultat = Record<string, string | number | boolean>;
const ms = (debut: number) => Math.round(performance.now() - debut);

export async function essaiFichiers(fs: Fs, cle: CryptoKey): Promise<Resultat> {
  const f = prefixer(fs, `diagnostic/local-${aleatoire(6)}`);
  let t = performance.now();
  await ecrireScelle(f, 'a.json', { texte: 'é'.repeat(1000) });
  const ecritureMs = ms(t);
  t = performance.now();
  const relu = await lireScelle(f, 'a.json');
  const lectureMs = ms(t);
  const complet = (await f.lire('a.json'))!.texte;
  await f.ecrire('a.json', complet.slice(0, complet.length / 2));
  const tronqueRejete = (await lireScelle(f, 'a.json')) === 'invalide';
  await f.supprimer('a.json');
  t = performance.now();
  const c = await chiffrer(cle, 'donnée personnelle');
  const chiffrementOk = (await dechiffrer(cle, c)) === 'donnée personnelle';
  return {
    ecritureLecture: relu !== null && relu !== 'invalide',
    ecritureMs, lectureMs, fichierTronqueRejete: tronqueRejete, chiffrementOk, chiffrementMs: ms(t),
  };
}

export async function essaiInterruption(racine: FileSystemDirectoryHandle): Promise<Resultat> {
  const d = await (await racine.getDirectoryHandle('diagnostic', { create: true }))
    .getDirectoryHandle('interruption', { create: true });
  const f = await d.getFileHandle('cible.json', { create: true });
  let w = await f.createWritable();
  await w.write('ancien contenu');
  await w.close();
  w = await f.createWritable();
  await w.write('x'.repeat(1_000_000));
  await w.abort();
  return { ecritureAbandonneeSansEffet: (await (await f.getFile()).text()) === 'ancien contenu' };
}

const REGIONS = ['Nord', 'Sud', 'Est', 'Ouest'];

export async function genererJeu(fs: Fs, nom: string, n: number, suivi: (i: number) => void): Promise<Resultat> {
  const f = prefixer(fs, `diagnostic/perf-${nom}`);
  let fait = 0;
  const t = performance.now();
  await parLots(Array.from({ length: n }, (_, i) => i + 1), 8, async (i) => {
    await publier(f, {
      id: idFiche(i), version: 1, parents: [], auteur: 'perf', session: 'perf', date: new Date().toISOString(),
      valeurs: { titre: `Dossier ${i}`, region: REGIONS[i % 4], montant: (i * 137) % 100000 },
    });
    if (++fait % 100 === 0 || fait === n) suivi(fait);
  });
  await f.ecrire('taille.txt', String(n));
  return { fiches: n, ecritureTotaleMs: ms(t), ecritureMoyenneMs: Math.round((performance.now() - t) / n) };
}

export async function mesurerJeu(fs: Fs, nom: string, suivi: (i: number) => void): Promise<Resultat> {
  const f = prefixer(fs, `diagnostic/perf-${nom}`);
  const n = Number((await f.lire('taille.txt'))?.texte);
  if (!n) throw new Error(`Jeu « ${nom} » introuvable : le générer d'abord`);
  let fait = 0;
  let t = performance.now();
  const index = await parLots(Array.from({ length: n }, (_, i) => idFiche(i + 1)), 8, async (id) => {
    const e = await charger(f, id);
    if (++fait % 100 === 0 || fait === n) suivi(fait);
    return { id, ...e.versions.get(e.tetes[0])?.valeurs };
  });
  const lectureFichesMs = ms(t);
  t = performance.now();
  const instantane = `index-${aleatoire(6)}`;
  const tranches = Math.ceil(n / 1000);
  for (let i = 0; i < tranches; i++)
    await ecrireScelle(f, `${instantane}/${i}.json`, { lignes: index.slice(i * 1000, (i + 1) * 1000) });
  const ecritureIndexMs = ms(t);
  t = performance.now();
  const lignes: any[] = [];
  for (let i = 0; i < tranches; i++) {
    const r = await lireScelle<{ lignes: any[] }>(f, `${instantane}/${i}.json`);
    if (r && r !== 'invalide') lignes.push(...r.objet.lignes);
  }
  const lectureIndexMs = ms(t);
  t = performance.now();
  const trouves = lignes.filter((l) => (l.region === 'Nord' && String(l.titre).includes('1')) || l.montant > 99000).length;
  return { fiches: lignes.length, lectureFichesMs, ecritureIndexMs, lectureIndexMs, rechercheMs: ms(t), trouves };
}
