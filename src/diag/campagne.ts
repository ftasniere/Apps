/**
 * Essais à plusieurs postes. Un coordinateur dépose des commandes sur le partage,
 * les participants les exécutent et déposent leur réponse.
 */
import type { Fs } from '../depot/fs';
import { aleatoire, ecrireScelle, lireScelle, parLots, pause } from '../depot/outils';
import { acquerir, type Verrou } from '../depot/verrous';
import { charger, publier, idFiche } from '../depot/versions';

export const prefixer = (fs: Fs, p: string): Fs => ({
  lister: (d) => fs.lister(d ? `${p}/${d}` : p),
  lire: (c) => fs.lire(`${p}/${c}`),
  ecrire: (c, t) => fs.ecrire(`${p}/${c}`, t),
  supprimer: (c) => fs.supprimer(`${p}/${c}`),
});

type Commande =
  | { type: 'ping' }
  | { type: 'verrou'; ressource: string; delai: number; marge: number }
  | { type: 'liberer'; ressource: string }
  | { type: 'ecriture'; fiche: string; base: string };

export interface Participant { session: string; poste: string; agent: string }

const PERIODE = 250;

export async function participer(fs: Fs, p: Participant, arret: AbortSignal, journal: (m: string) => void) {
  const vues = new Set(await fs.lister('commandes'));
  await ecrireScelle(fs, `participants/${p.session}.json`, p);
  const verrous = new Map<string, Verrou>();
  journal('Participant prêt, en attente des commandes du coordinateur.');
  while (!arret.aborted) {
    for (const nom of await fs.lister('commandes')) {
      if (vues.has(nom) || !nom.endsWith('.json')) continue;
      const lu = await lireScelle<Commande>(fs, `commandes/${nom}`);
      if (lu === null || lu === 'invalide') continue; // pas encore complet : au prochain tour
      vues.add(nom);
      const c = lu.objet;
      let reponse: object = {};
      if (c.type === 'verrou') {
        const r = await acquerir(fs, `verrous/${c.ressource}`, {
          session: p.session, utilisateur: p.poste, delai: c.delai, marge: c.marge, duree: 3_600_000,
        });
        if (r.obtenu) verrous.set(c.ressource, r.verrou);
        reponse = { obtenu: r.obtenu };
      } else if (c.type === 'liberer') {
        await verrous.get(c.ressource)?.liberer();
        verrous.delete(c.ressource);
      } else if (c.type === 'ecriture') {
        const fichier = await publier(fs, {
          id: c.fiche, version: 2, parents: [c.base], auteur: p.poste, session: p.session,
          date: new Date().toISOString(), valeurs: { par: p.session },
        });
        reponse = { fichier };
      }
      await ecrireScelle(fs, `reponses/${nom.slice(0, -5)}__${p.session}.json`, reponse);
      if (c.type !== 'ping' && c.type !== 'liberer') journal(`${c.type} exécuté`);
    }
    await pause(PERIODE);
  }
  for (const v of verrous.values()) await v.liberer();
  await fs.supprimer(`participants/${p.session}.json`);
}

export async function listerParticipants(fs: Fs): Promise<Participant[]> {
  const res = await parLots(await fs.lister('participants'), 8, (n) => lireScelle<Participant>(fs, `participants/${n}`));
  return res.flatMap((r) => (r && r !== 'invalide' ? [r.objet] : []));
}

async function commander(fs: Fs, commande: Commande, participants: Participant[], delaiMax = 120_000) {
  const id = `${Date.now()}-${aleatoire(6)}`;
  const reponses = new Map<string, any>();
  const debut = performance.now();
  await ecrireScelle(fs, `commandes/${id}.json`, commande);
  while (reponses.size < participants.length) {
    if (performance.now() - debut > delaiMax) throw new Error(`Réponses manquantes (${reponses.size}/${participants.length})`);
    for (const p of participants) {
      if (reponses.has(p.session)) continue;
      const r = await lireScelle(fs, `reponses/${id}__${p.session}.json`);
      if (r && r !== 'invalide') reponses.set(p.session, { ...(r.objet as Record<string, unknown>), duree: performance.now() - debut });
    }
    await pause(PERIODE);
  }
  return reponses;
}

export const centile = (v: number[], c: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.ceil((c / 100) * v.length) - 1)] ?? 0;

type Suivi = (fait: number, total: number) => void;

/**
 * Aller-retour commande → réponse, proche de 2 × D au pire (D : délai de visibilité). Comme le pire cas est rarement
 * observé, l'attente proposée ajoute 25 % au maximum mesuré, puis la marge.
 */
export async function essaiVisibilite(fs: Fs, participants: Participant[], essais: number, suivi: Suivi) {
  const durees: number[] = [];
  for (let i = 0; i < essais; i++) {
    for (const r of (await commander(fs, { type: 'ping' }, participants)).values()) durees.push(r.duree);
    suivi(i + 1, essais);
  }
  const marge = 2000;
  return {
    mesures: durees.length,
    medianeMs: Math.round(centile(durees, 50)),
    p99Ms: Math.round(centile(durees, 99)),
    maxMs: Math.round(Math.max(...durees)),
    delaiVerrouProposeMs: Math.ceil((1.25 * Math.max(...durees) + marge) / 500) * 500,
    margeMs: marge,
  };
}

export async function essaiVerrous(
  fs: Fs, participants: Participant[], essais: number, delai: number, marge: number, suivi: Suivi,
) {
  let doubles = 0, aucun = 0;
  const serie = aleatoire(5);
  for (let i = 0; i < essais; i++) {
    const ressource = `${serie}-${i}`;
    const r = await commander(fs, { type: 'verrou', ressource, delai, marge }, participants);
    const gagnants = [...r.values()].filter((x) => x.obtenu).length;
    if (gagnants > 1) doubles++;
    if (gagnants === 0) aucun++;
    await commander(fs, { type: 'liberer', ressource }, participants);
    suivi(i + 1, essais);
  }
  return { essais, doublesAttributions: doubles, sansAttribution: aucun, delaiMs: delai, margeMs: marge };
}

export async function essaiEcritures(fs: Fs, participants: Participant[], essais: number, attente: number, suivi: Suivi) {
  let attendues = 0, perdues = 0, conflitsDetectes = 0;
  const depart = Math.floor(Math.random() * 900_000);
  for (let i = 0; i < essais; i++) {
    const fiche = idFiche(depart + i);
    const base = await publier(fs, {
      id: fiche, version: 1, parents: [], auteur: 'coordinateur', session: 'coord',
      date: new Date().toISOString(), valeurs: {},
    });
    const r = await commander(fs, { type: 'ecriture', fiche, base }, participants);
    const ecrites: string[] = [...r.values()].map((x) => x.fichier);
    const limite = Date.now() + attente * 2;
    let etat = await charger(fs, fiche);
    while (!ecrites.every((n) => etat.versions.has(n)) && Date.now() < limite) {
      await pause(PERIODE);
      etat = await charger(fs, fiche);
    }
    attendues += ecrites.length;
    perdues += ecrites.filter((n) => !etat.versions.has(n)).length;
    if (etat.tetes.length === ecrites.length) conflitsDetectes++;
    suivi(i + 1, essais);
  }
  return { essais, versionsAttendues: attendues, versionsPerdues: perdues, conflitsDetectes };
}
