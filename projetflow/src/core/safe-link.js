/**
 * Liens issus des données (pièces jointes, références) : seuls http et https sont cliquables.
 * Contrôle appliqué à l'écriture ET à l'affichage : un fichier modifié à la main ne doit jamais produire de lien exécutable
 * (`javascript:`, `data:`, `vbscript:`, `file:`…).
 */
const MAX_LENGTH = 2000;

export function safeHref(link) {
  if (typeof link !== 'string' || link.length > MAX_LENGTH) return undefined;
  try {
    const url = new URL(link);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export const isSafeLink = (link) => safeHref(link) !== undefined;
