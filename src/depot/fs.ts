/** Accès minimal aux fichiers. Les chemins sont relatifs au dépôt : "a/b/c.json". */
export interface Fs {
  /** Noms des fichiers et sous-dossiers ; [] si le dossier n'existe pas. */
  lister(dossier: string): Promise<string[]>;
  lire(chemin: string): Promise<{ texte: string; modifie: number } | null>;
  ecrire(chemin: string, texte: string): Promise<void>;
  supprimer(chemin: string): Promise<void>;
}
