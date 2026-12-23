import type { Fs } from './fs';
import { canonique, ecrireScelle, lireScelle, parLots } from './outils';

export type Valeurs = Record<string, unknown>;
export interface Version {
  id: string; version: number; parents: string[]; auteur: string; session: string; date: string; valeurs: Valeurs;
}
export interface EtatFiche {
  versions: Map<string, Version>;
  /** Versions sans descendante, la courante en premier. Plus d'une : conflit. */
  tetes: string[];
  invalides: string[];
}

export const dossierFiche = (id: string) =>
  `fiches/${String(Math.floor(Number(id.slice(4)) / 1000)).padStart(3, '0')}/${id}`;
export const idFiche = (n: number) => `FIC-${String(n).padStart(6, '0')}`;

export async function charger(fs: Fs, id: string): Promise<EtatFiche> {
  const dossier = dossierFiche(id);
  const noms = (await fs.lister(dossier)).filter((n) => n.endsWith('.json'));
  const versions = new Map<string, Version>();
  const invalides: string[] = [];
  await parLots(noms, 8, async (nom) => {
    const r = await lireScelle<Version>(fs, `${dossier}/${nom}`);
    if (r === 'invalide') invalides.push(nom);
    else if (r) versions.set(nom.slice(0, -5), r.objet);
  });
  const parents = new Set([...versions.values()].flatMap((v) => v.parents));
  const tetes = [...versions.keys()]
    .filter((n) => !parents.has(n))
    .sort((a, b) => {
      const x = versions.get(a)!, y = versions.get(b)!;
      return y.version - x.version || y.date.localeCompare(x.date) || b.localeCompare(a);
    });
  return { versions, tetes, invalides };
}

/** Publie une nouvelle version dans un nouveau fichier. Rien n'est jamais réécrit. */
export async function publier(fs: Fs, v: Version): Promise<string> {
  const nom = `v${String(v.version).padStart(6, '0')}__${v.session}`;
  const chemin = `${dossierFiche(v.id)}/${nom}.json`;
  if (await fs.lire(chemin)) throw new Error(`La version ${nom} existe déjà`);
  await ecrireScelle(fs, chemin, v);
  const relu = await lireScelle<Version>(fs, chemin);
  if (relu === null || relu === 'invalide') throw new Error(`Écriture non vérifiée : ${chemin}`);
  return nom;
}

export type Enregistrement = { ok: true; nom: string } | { ok: false; etat: EtatFiche };

export async function enregistrer(
  fs: Fs, id: string, base: string | null, valeurs: Valeurs, auteur: string, session: string,
): Promise<Enregistrement> {
  const etat = await charger(fs, id);
  const attendu = base === null ? [] : [base];
  if (canonique(etat.tetes) !== canonique(attendu)) return { ok: false, etat };
  const version = base === null ? 1 : etat.versions.get(base)!.version + 1;
  const nom = await publier(fs, { id, version, parents: attendu, auteur, session, date: new Date().toISOString(), valeurs });
  return { ok: true, nom };
}

/** Ancêtre commun le plus récent de deux versions. */
export function ancetre(etat: EtatFiche, a: string, b: string): Version | undefined {
  const lignee = (depart: string) => {
    const vus = new Set<string>();
    const pile = [depart];
    while (pile.length) {
      const n = pile.pop()!;
      if (vus.has(n)) continue;
      vus.add(n);
      pile.push(...(etat.versions.get(n)?.parents ?? []));
    }
    return vus;
  };
  const deA = lignee(a);
  return [...lignee(b)]
    .filter((n) => deA.has(n) && etat.versions.has(n))
    .map((n) => etat.versions.get(n)!)
    .sort((x, y) => y.version - x.version)[0];
}

/** Fusion à trois voies, champ par champ. `conflits` : champs modifiés différemment des deux côtés. */
export function fusionner(base: Valeurs, mienne: Valeurs, autre: Valeurs) {
  const valeurs: Valeurs = {};
  const conflits: string[] = [];
  for (const k of new Set([...Object.keys(base), ...Object.keys(mienne), ...Object.keys(autre)])) {
    const [b, m, a] = [base[k], mienne[k], autre[k]].map(canonique);
    if (m === a || a === b) valeurs[k] = mienne[k];
    else if (m === b) valeurs[k] = autre[k];
    else {
      valeurs[k] = mienne[k];
      conflits.push(k);
    }
  }
  return { valeurs, conflits };
}
