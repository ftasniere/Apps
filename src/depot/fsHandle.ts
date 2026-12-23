import type { Fs } from './fs';

const absent = (e: unknown) => e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');

/** Implémentation sur un dossier choisi par l'utilisateur (File System Access API). */
export function fsHandle(racine: FileSystemDirectoryHandle): Fs {
  async function dossier(parties: string[], creer: boolean) {
    let d = racine;
    for (const p of parties) d = await d.getDirectoryHandle(p, { create: creer });
    return d;
  }
  const couper = (chemin: string) => {
    const p = chemin.split('/');
    return { nom: p.pop()!, parents: p };
  };
  return {
    async lister(chemin) {
      try {
        const d = await dossier(chemin.split('/').filter(Boolean), false);
        const noms: string[] = [];
        for await (const nom of (d as any).keys()) noms.push(nom);
        return noms.sort();
      } catch (e) {
        if (absent(e)) return [];
        throw e;
      }
    },
    async lire(chemin) {
      const { nom, parents } = couper(chemin);
      try {
        const f = await (await (await dossier(parents, false)).getFileHandle(nom)).getFile();
        return { texte: await f.text(), modifie: f.lastModified };
      } catch (e) {
        // NotReadableError : fichier remplacé pendant la lecture, il sera relu au passage suivant.
        if (absent(e) || (e instanceof DOMException && e.name === 'NotReadableError')) return null;
        throw e;
      }
    },
    async ecrire(chemin, texte) {
      const { nom, parents } = couper(chemin);
      const f = await (await dossier(parents, true)).getFileHandle(nom, { create: true });
      const w = await f.createWritable();
      try {
        await w.write(texte);
        await w.close();
      } catch (e) {
        await w.abort().catch(() => {});
        throw e;
      }
    },
    async supprimer(chemin) {
      const { nom, parents } = couper(chemin);
      try {
        await (await dossier(parents, false)).removeEntry(nom);
      } catch (e) {
        if (!absent(e)) throw e;
      }
    },
  };
}
