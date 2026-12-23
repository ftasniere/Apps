import type { Fs } from './fs';
import { aleatoire, ecrireScelle, lireScelle } from './outils';

const ITERATIONS = 600_000;
const b64 = (o: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(o)));
const octets = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export interface Chiffre { chiffre: string; iv: string }
export interface Depot { id: string; schema: 1; sel: string; iterations: number; cle: Chiffre }

async function cleDeMotDePasse(motDePasse: string, sel: Uint8Array<ArrayBuffer>, iterations: number) {
  const brut = await crypto.subtle.importKey('raw', new TextEncoder().encode(motDePasse), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations },
    brut, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function chiffrer(cle: CryptoKey, texte: string): Promise<Chiffre> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, new TextEncoder().encode(texte));
  return { chiffre: b64(c), iv: b64(iv) };
}

export async function dechiffrer(cle: CryptoKey, c: Chiffre): Promise<string> {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(c.iv) }, cle, octets(c.chiffre)));
}

const importer = (brut: string) => crypto.subtle.importKey('raw', octets(brut), 'AES-GCM', false, ['encrypt', 'decrypt']);

export const lireDepot = async (fs: Fs) => {
  const r = await lireScelle<Depot>(fs, 'depot.json');
  if (r === 'invalide') throw new Error('depot.json est illisible ou incomplet');
  return r?.objet ?? null;
};

export async function initialiserDepot(fs: Fs, motDePasse: string, iterations = ITERATIONS) {
  if (await fs.lire('depot.json')) throw new Error('Ce dossier contient déjà un dépôt');
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const donnee = b64(crypto.getRandomValues(new Uint8Array(32)));
  const cle = await chiffrer(await cleDeMotDePasse(motDePasse, sel, iterations), donnee);
  await ecrireScelle(fs, 'depot.json', { id: aleatoire(16), schema: 1, sel: b64(sel), iterations, cle } satisfies Depot);
  return importer(donnee);
}

export async function ouvrirDepot(depot: Depot, motDePasse: string): Promise<CryptoKey> {
  const enveloppe = await cleDeMotDePasse(motDePasse, octets(depot.sel), depot.iterations);
  try {
    return await importer(await dechiffrer(enveloppe, depot.cle));
  } catch {
    throw new Error('Mot de passe incorrect');
  }
}
