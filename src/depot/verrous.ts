import type { Fs } from './fs';
import { aleatoire, ecrireScelle, lireScelle, pause } from './outils';

/**
 * Verrou coopératif. Chaque session n'écrit que son propre fichier : <dossier>/<session>.json.
 *
 * Exclusion, D étant le délai de visibilité du partage : si l'attente `delai` vaut au moins 2 D + `marge`, et si la
 * promotion en « détenu » suit la relecture en moins de `marge`, une session qui n'a pas vu une demande concurrente
 * est forcément vue comme détentrice par celle-ci. La session mesure ce temps et renonce s'il est dépassé.
 * Les heures des différents postes ne sont jamais comparées.
 */
export interface Demande { session: string; utilisateur: string; etat: 'demande' | 'detenu'; jeton: string; battement: number }

export interface Options { session: string; utilisateur: string; delai: number; marge: number; duree: number; attendre?: (ms: number) => Promise<void> }

export async function demandesValides(fs: Fs, dossier: string, session: string, duree: number): Promise<Demande[]> {
  const noms = (await fs.lister(dossier)).filter((n) => n.endsWith('.json') && n !== `${session}.json`);
  if (!noms.length) return [];
  // L'âge se mesure entre deux dates de modification posées par le stockage, pas avec l'horloge du poste.
  let maintenant = Date.now();
  if (Number.isFinite(duree)) {
    const temoin = `${dossier}/${session}.temoin`;
    await fs.ecrire(temoin, aleatoire());
    maintenant = (await fs.lire(temoin))?.modifie ?? maintenant;
    await fs.supprimer(temoin);
  }
  const res: Demande[] = [];
  for (const nom of noms) {
    const d = await lireScelle<Demande>(fs, `${dossier}/${nom}`);
    if (d === null) continue;
    if (d === 'invalide') {
      // Fichier en cours d'écriture : par prudence, il compte comme détenu tant qu'il est récent.
      const brut = await fs.lire(`${dossier}/${nom}`);
      if (brut && maintenant - brut.modifie <= duree)
        res.push({ session: nom.slice(0, -5), utilisateur: '?', etat: 'detenu', jeton: '', battement: 0 });
    } else if (maintenant - d.modifie <= duree) res.push(d.objet);
  }
  return res;
}

export interface Verrou { renouveler(): Promise<void>; liberer(): Promise<void> }
export type Resultat = { obtenu: true; verrou: Verrou } | { obtenu: false; detenteur: string };

export async function acquerir(fs: Fs, dossier: string, o: Options): Promise<Resultat> {
  const chemin = `${dossier}/${o.session}.json`;
  const moi: Demande = { session: o.session, utilisateur: o.utilisateur, etat: 'demande', jeton: aleatoire(12), battement: 0 };
  const autres = () => demandesValides(fs, dossier, o.session, o.duree);

  const deja = (await autres()).find((d) => d.etat === 'detenu');
  if (deja) return { obtenu: false, detenteur: deja.utilisateur };

  await ecrireScelle(fs, chemin, moi);
  await (o.attendre ?? pause)(o.delai);
  const relecture = performance.now();
  const renoncer = async (detenteur: string): Promise<Resultat> => {
    await fs.supprimer(chemin);
    return { obtenu: false, detenteur };
  };
  const gagnant = (await autres()).find((d) => d.etat === 'detenu' || d.jeton < moi.jeton);
  if (gagnant) return renoncer(gagnant.utilisateur);
  moi.etat = 'detenu';
  await ecrireScelle(fs, chemin, moi);
  if (performance.now() - relecture > o.marge) return renoncer('(poste ou réseau trop lent, réessayer)');
  return {
    obtenu: true,
    verrou: {
      async renouveler() {
        moi.battement++;
        await ecrireScelle(fs, chemin, moi);
      },
      liberer: () => fs.supprimer(chemin),
    },
  };
}

/** Numéro unique jamais réutilisé : une réservation est un verrou sans expiration, jamais libéré. */
export async function reserverNumero(fs: Fs, dossier: string, o: Omit<Options, 'duree'>): Promise<number> {
  let n = Math.max(0, ...(await fs.lister(dossier)).map(Number).filter(Number.isFinite)) + 1;
  for (;;) {
    const r = await acquerir(fs, `${dossier}/${String(n).padStart(6, '0')}`, { ...o, duree: Infinity });
    if (r.obtenu) return n;
    n++;
  }
}
