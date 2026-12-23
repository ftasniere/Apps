import type { Fs } from './fs';

interface Etat { texte: string | null; date: number; auteur: number }

/**
 * Partage simulé pour les tests : chaque client voit ses écritures immédiatement,
 * celles des autres après `delai` ms (comme un cache SMB).
 */
export function partageMemoire(delai = 0) {
  const fichiers = new Map<string, Etat[]>();
  let clients = 0;
  return {
    client(): Fs {
      const moi = ++clients;
      const visible = (chemin: string): Etat | null => {
        const limite = Date.now() - delai;
        const h = fichiers.get(chemin) ?? [];
        for (let i = h.length - 1; i >= 0; i--)
          if (h[i].auteur === moi || h[i].date <= limite) return h[i].texte === null ? null : h[i];
        return null;
      };
      const publier = (chemin: string, texte: string | null) => {
        const h = fichiers.get(chemin) ?? [];
        h.push({ texte, date: Date.now(), auteur: moi });
        fichiers.set(chemin, h);
      };
      return {
        async lister(dossier) {
          const prefixe = dossier ? dossier + '/' : '';
          const noms = new Set<string>();
          for (const chemin of fichiers.keys())
            if (chemin.startsWith(prefixe) && visible(chemin)) noms.add(chemin.slice(prefixe.length).split('/')[0]);
          return [...noms].sort();
        },
        async lire(chemin) {
          const e = visible(chemin);
          return e ? { texte: e.texte!, modifie: e.date } : null;
        },
        async ecrire(chemin, texte) { publier(chemin, texte); },
        async supprimer(chemin) { publier(chemin, null); },
      };
    },
  };
}
