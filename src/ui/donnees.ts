import type { Fs } from '../depot/fs';
import { chiffrer, dechiffrer, type Chiffre } from '../depot/chiffrement';
import { canonique, ecrireScelle, lireScelle } from '../depot/outils';
import { dossierFiche, idFiche, publier, type Valeurs } from '../depot/versions';

export const CHAMPS = [
  { id: 'titre', libelle: 'Titre', type: 'text' },
  { id: 'region', libelle: 'Région', type: 'liste', valeurs: ['Nord', 'Sud', 'Est', 'Ouest'] },
  { id: 'montant', libelle: 'Montant (€)', type: 'number' },
  { id: 'echeance', libelle: 'Échéance', type: 'date' },
  { id: 'email', libelle: 'Courriel (chiffré)', type: 'email', sensible: true },
] as const;

export async function enClair(cle: CryptoKey, v: Valeurs): Promise<Valeurs> {
  const res = { ...v };
  for (const c of CHAMPS)
    if ('sensible' in c && res[c.id]) res[c.id] = await dechiffrer(cle, res[c.id] as Chiffre);
  return res;
}

/** Chiffre les champs sensibles, en gardant le chiffré existant d'une valeur inchangée. */
export async function sceller(cle: CryptoKey, clair: Valeurs, references: Valeurs[]): Promise<Valeurs> {
  const res = { ...clair };
  for (const c of CHAMPS) {
    if (!('sensible' in c) || !res[c.id]) continue;
    let existant: unknown;
    for (const r of references)
      if (r[c.id] && canonique((await enClair(cle, r))[c.id]) === canonique(clair[c.id])) existant = r[c.id];
    res[c.id] = existant ?? (await chiffrer(cle, String(clair[c.id])));
  }
  return res;
}

export async function creerDemo(fs: Fs, cle: CryptoKey) {
  const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const sujets = ['Renouvellement de contrat', 'Demande de devis', 'Réclamation', 'Ouverture de compte', 'Audit annuel'];
  for (let i = 1; i <= 12; i++)
    await publier(fs, {
      id: idFiche(i), version: 1, parents: [], auteur: 'démo', session: 'demo', date: new Date().toISOString(),
      valeurs: await sceller(cle, {
        titre: `${sujets[i % sujets.length]} n° ${i}`, region: CHAMPS[1].valeurs[i % 4], montant: i * 1250,
        echeance: jour(i * 6 - 20), email: `contact${i}@exemple.fr`,
      }, []),
    });
}

export const listerDemo = async (fs: Fs) =>
  (await fs.lister(dossierFiche(idFiche(1)).split('/').slice(0, 2).join('/'))).filter((n) => n.startsWith('FIC-'));

const VERROU_DEFAUT = { delai: 22_000, marge: 2_000 };

/** Réglage du verrou : valeur prudente tant que le délai de visibilité n'a pas été mesuré. */
export async function lireReglageVerrou(fs: Fs) {
  const noms = (await fs.lister('parametres')).filter((n) => n.startsWith('verrou-'));
  for (const nom of noms.reverse()) {
    const r = await lireScelle<typeof VERROU_DEFAUT>(fs, `parametres/${nom}`);
    if (r && r !== 'invalide') return r.objet;
  }
  return VERROU_DEFAUT;
}

export const publierReglageVerrou = (fs: Fs, r: typeof VERROU_DEFAUT) =>
  ecrireScelle(fs, `parametres/verrou-${Date.now()}.json`, r);
