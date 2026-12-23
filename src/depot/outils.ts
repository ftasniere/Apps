import type { Fs } from './fs';

export const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const aleatoire = (n = 8) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((o) => (o % 36).toString(36)).join('');

/** JSON à clés triées, pour une empreinte stable. */
export function canonique(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonique(x)}`)
      .join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

export async function sha256(texte: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return [...new Uint8Array(h)].map((o) => o.toString(16).padStart(2, '0')).join('');
}

/** Écrit un objet accompagné de son empreinte, pour reconnaître un fichier incomplet. */
export async function ecrireScelle(fs: Fs, chemin: string, objet: object) {
  await fs.ecrire(chemin, JSON.stringify({ ...objet, empreinte: await sha256(canonique(objet)) }));
}

export async function lireScelle<T>(fs: Fs, chemin: string): Promise<{ objet: T; modifie: number } | 'invalide' | null> {
  const f = await fs.lire(chemin);
  if (!f) return null;
  try {
    const { empreinte, ...objet } = JSON.parse(f.texte);
    if (empreinte !== (await sha256(canonique(objet)))) return 'invalide';
    return { objet: objet as T, modifie: f.modifie };
  } catch {
    return 'invalide';
  }
}

/** Exécute `f` sur chaque élément avec au plus `n` opérations simultanées. */
export async function parLots<T, R>(elements: T[], n: number, f: (e: T, i: number) => Promise<R>): Promise<R[]> {
  const res = new Array<R>(elements.length);
  let suivant = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, elements.length) }, async () => {
      while (suivant < elements.length) {
        const i = suivant++;
        res[i] = await f(elements[i], i);
      }
    }),
  );
  return res;
}
