import type { Fs } from '../depot/fs';

export interface Contexte {
  fs: Fs;
  racine: FileSystemDirectoryHandle;
  cle: CryptoKey;
  depotId: string;
  poste: string;
  /** Identifiant propre à cet onglet. */
  session: string;
  autorisationInitiale: string;
  verrou: { delai: number; marge: number };
}

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
