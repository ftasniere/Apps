/**
 * Enveloppe commune des fichiers JSON : schemaVersion, revision, updatedAt, updatedBy, contentHash.
 * contentHash = SHA-256 du JSON canonique (clés triées) de tout sauf les métadonnées : il détecte
 * les modifications de contenu, sans dépendre de l'ordre des clés ni de l'horodatage. Ce n'est pas une signature.
 */
import { AppError } from '../core/errors.js';
import { parseJson } from '../core/safe-json.js';
import { DATA_FILES, schemaVersionOf } from './files.js';

export const META_KEYS = Object.freeze(['revision', 'updatedAt', 'updatedBy', 'contentHash']);

const sortValue = (value) => {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sortValue(value[k])]),
    );
  return value;
};

/** JSON déterministe : mêmes données ⇒ même texte, quel que soit l'ordre des clés. */
export const canonicalize = (value) => JSON.stringify(sortValue(value));

export async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computeContentHash(envelope) {
  const body = Object.fromEntries(Object.entries(envelope).filter(([key]) => !META_KEYS.includes(key)));
  return `sha256:${await sha256Hex(canonicalize(body))}`;
}

export function createEmptyEnvelope(domain, { now = Date.now() } = {}) {
  if (!Object.hasOwn(DATA_FILES, domain)) throw new Error(`Domaine inconnu : ${domain}`);
  return {
    schemaVersion: schemaVersionOf(domain),
    revision: 0,
    updatedAt: new Date(now).toISOString(),
    updatedBy: null,
    contentHash: null,
    ...Object.fromEntries(DATA_FILES[domain].collections.map((name) => [name, []])),
  };
}

/** Nouvelle enveloppe : révision incrémentée, horodatage, auteur et empreinte recalculés. */
export async function sealEnvelope(envelope, { now = Date.now(), updatedBy = null } = {}) {
  const sealed = { ...envelope, revision: (envelope.revision ?? 0) + 1, updatedAt: new Date(now).toISOString(), updatedBy };
  sealed.contentHash = await computeContentHash(sealed);
  return sealed;
}

const corrupt = (cause, file) =>
  new AppError(
    'E_DATA_CORRUPT',
    file
      ? `Le fichier « ${file} » est illisible ou invalide : il n’a pas été modifié.`
      : 'Fichier de données illisible ou invalide : il n’a pas été modifié.',
    { cause, details: file ? { file } : undefined },
  );

export function parseEnvelope(text, file) {
  let value;
  try {
    value = parseJson(text);
  } catch (error) {
    throw corrupt(error, file);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Number.isInteger(value.schemaVersion)) throw corrupt(undefined, file);
  return value;
}

/**
 * Contrôle de structure d'un fichier lu : chaque collection connue doit être un tableau d'objets. Un fichier modifié à la main
 * ou synchronisé partiellement produit alors une erreur explicite (E_DATA_CORRUPT, nom du fichier) et non un `TypeError` opaque.
 */
export function assertShape(domain, envelope) {
  if (!Object.hasOwn(DATA_FILES, domain)) return;
  const file = DATA_FILES[domain].file;
  for (const name of DATA_FILES[domain].collections) {
    if (!(name in envelope)) continue;
    const items = envelope[name];
    if (!Array.isArray(items)) throw corrupt(new Error(`collection « ${name} » : tableau attendu`), file);
    for (const item of items)
      if (item === null || typeof item !== 'object' || Array.isArray(item))
        throw corrupt(new Error(`collection « ${name} » : objet attendu`), file);
  }
}

export const serializeEnvelope = (envelope) => `${JSON.stringify(envelope, null, 2)}\n`;
