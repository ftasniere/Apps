import { describe, expect, it } from 'vitest';
import { partageMemoire } from '../src/depot/fsMemoire';
import { acquerir, reserverNumero } from '../src/depot/verrous';
import { ancetre, charger, enregistrer, fusionner, publier } from '../src/depot/versions';
import { initialiserDepot, lireDepot, ouvrirDepot, chiffrer, dechiffrer } from '../src/depot/chiffrement';
import { ecrireScelle, lireScelle, pause } from '../src/depot/outils';

const D = 40;
const opts = (session: string, delai: number, marge = D) => ({ session, utilisateur: session, delai, marge, duree: 60_000 });
const base = { id: 'FIC-000001', auteur: 'a', date: '2026-01-01T00:00:00Z' };

async function concurrence(delai: number, essais: number, n = 4) {
  const partage = partageMemoire(D);
  const clients = Array.from({ length: n }, () => partage.client());
  const gagnants = await Promise.all(
    Array.from({ length: essais }, async (_, e) => {
      const r = await Promise.all(
        clients.map(async (fs, i) => {
          await pause(Math.random() * 3 * D); // arrivées décalées, avant et après la visibilité
          return acquerir(fs, `v/${e}`, opts(`s${i}`, delai, delai >= 2 * D ? delai - 2 * D : Infinity));
        }),
      );
      return r.filter((x) => x.obtenu).length;
    }),
  );
  return { doubles: gagnants.filter((g) => g > 1).length, obtenus: gagnants.filter((g) => g === 1).length };
}

describe('verrou', () => {
  it("n'attribue jamais deux fois quand l'attente dépasse 2 × le délai de visibilité", async () => {
    const r = await concurrence(3 * D, 100);
    expect(r.doubles).toBe(0);
    expect(r.obtenus).toBeGreaterThan(80);
  });

  it("laisse passer des doubles attributions quand l'attente est trop courte", async () => {
    expect((await concurrence(D / 4, 100)).doubles).toBeGreaterThan(0);
  });

  it('refuse tant que le détenteur est là, puis accepte après libération', async () => {
    const p = partageMemoire();
    const a = await acquerir(p.client(), 'v', opts('a', 1));
    const b = p.client();
    expect(await acquerir(b, 'v', opts('b', 1))).toEqual({ obtenu: false, detenteur: 'a' });
    if (a.obtenu) await a.verrou.liberer();
    expect((await acquerir(b, 'v', opts('b', 1))).obtenu).toBe(true);
  });

  it('reprend un verrou expiré', async () => {
    const p = partageMemoire();
    await acquerir(p.client(), 'v', opts('a', 1));
    await pause(30);
    expect((await acquerir(p.client(), 'v', { ...opts('b', 1), duree: 10 })).obtenu).toBe(true);
  });

  it('ne réserve jamais deux fois le même numéro', async () => {
    const p = partageMemoire(D);
    const n = await Promise.all(
      ['a', 'b', 'c', 'd'].map((s) => reserverNumero(p.client(), 'compteurs', opts(s, 3 * D))),
    );
    expect(new Set(n).size).toBe(4);
  });
});

describe('versions', () => {
  it('conserve les deux saisies concurrentes et signale le conflit', async () => {
    const p = partageMemoire(D);
    const [a, b] = [p.client(), p.client()];
    const r = await enregistrer(a, base.id, null, { titre: 'x', n: 1 }, 'a', 'a');
    if (!r.ok) throw new Error();
    await pause(2 * D);
    const [ra, rb] = await Promise.all([
      enregistrer(a, base.id, r.nom, { titre: 'A', n: 1 }, 'a', 'a'),
      enregistrer(b, base.id, r.nom, { titre: 'x', n: 2 }, 'b', 'b'),
    ]);
    expect(ra.ok && rb.ok).toBe(true); // aucun des deux ne voyait l'autre
    await pause(2 * D);
    const etat = await charger(a, base.id);
    expect(etat.tetes).toHaveLength(2);
    const [x, y] = etat.tetes;
    const f = fusionner(ancetre(etat, x, y)!.valeurs, etat.versions.get(x)!.valeurs, etat.versions.get(y)!.valeurs);
    expect(f).toEqual({ valeurs: { titre: 'A', n: 2 }, conflits: [] });
    await publier(a, { ...base, version: 3, parents: etat.tetes, session: 'a', valeurs: f.valeurs });
    expect((await charger(a, base.id)).tetes).toHaveLength(1);
  });

  it('refuse une saisie partie d’une version dépassée', async () => {
    const fs = partageMemoire().client();
    const r = await enregistrer(fs, base.id, null, {}, 'a', 'a');
    if (!r.ok) throw new Error();
    await enregistrer(fs, base.id, r.nom, { v: 1 }, 'a', 'a');
    expect((await enregistrer(fs, base.id, r.nom, { v: 2 }, 'b', 'b')).ok).toBe(false);
  });

  it('signale un champ modifié des deux côtés', () => {
    expect(fusionner({ t: 'x' }, { t: 'a' }, { t: 'b' }).conflits).toEqual(['t']);
  });

  it('écarte un fichier tronqué', async () => {
    const fs = partageMemoire().client();
    await ecrireScelle(fs, 'f.json', { a: 1 });
    const complet = (await fs.lire('f.json'))!.texte;
    await fs.ecrire('f.json', complet.slice(0, 10));
    expect(await lireScelle(fs, 'f.json')).toBe('invalide');
  });
});

describe('chiffrement', () => {
  it('ouvre avec le bon mot de passe seulement', async () => {
    const fs = partageMemoire().client();
    const cle = await initialiserDepot(fs, 'secret-demo', 1000);
    const c = await chiffrer(cle, 'jean@exemple.fr');
    const depot = (await lireDepot(fs))!;
    expect(await dechiffrer(await ouvrirDepot(depot, 'secret-demo'), c)).toBe('jean@exemple.fr');
    await expect(ouvrirDepot(depot, 'faux')).rejects.toThrow('Mot de passe incorrect');
  });
});
