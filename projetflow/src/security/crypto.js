/**
 * Hachage de mots de passe : PBKDF2-HMAC-SHA-256 (Web Crypto), sel unique par hachage.
 * Argon2 n'est pas disponible nativement dans les navigateurs ; PBKDF2 est l'alternative retenue.
 */
export const PBKDF2_ITERATIONS = 600_000; // recommandation OWASP pour PBKDF2-HMAC-SHA-256
const ALGO = 'pbkdf2-sha256';
const SALT_BYTES = 16;
const HASH_BITS = 256;
const MAX_ITERATIONS = 10_000_000; // borne contre les enregistrements falsifiés

const subtle = () => globalThis.crypto.subtle;
const encoder = new TextEncoder();

const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

async function derive(password, salt, iterations) {
  const key = await subtle().importKey('raw', encoder.encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, HASH_BITS));
}

/** @returns {Promise<{ algo: string, iterations: number, salt: string, hash: string }>} */
export async function hashPassword(password, { iterations = PBKDF2_ITERATIONS } = {}) {
  const salt = randomBytes(SALT_BYTES);
  return { algo: ALGO, iterations, salt: toB64(salt), hash: toB64(await derive(password, salt, iterations)) };
}

/** Vérification à temps constant. Retourne false pour tout enregistrement invalide. */
export async function verifyPassword(password, record) {
  try {
    if (
      !record ||
      record.algo !== ALGO ||
      !Number.isInteger(record.iterations) ||
      record.iterations < 1 ||
      record.iterations > MAX_ITERATIONS
    )
      return false;
    const expected = fromB64(record.hash);
    const actual = await derive(password, fromB64(record.salt), record.iterations);
    if (expected.length !== actual.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i += 1) diff |= expected[i] ^ actual[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export const needsRehash = (record, minIterations = PBKDF2_ITERATIONS) => record.algo !== ALGO || record.iterations < minIterations;

// Alphabet sans caractères ambigus (I, O, l, 0, 1) : 57 symboles.
const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** Mot de passe temporaire (CSPRNG, échantillonnage par rejet : aucun biais). */
export function generateTemporaryPassword(length = 16) {
  const limit = 256 - (256 % TEMP_ALPHABET.length);
  let out = '';
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < limit && out.length < length) out += TEMP_ALPHABET[byte % TEMP_ALPHABET.length];
    }
  }
  return out;
}

/** Jeton aléatoire hexadécimal (identifiant de session). */
export const randomToken = (bytes = 16) => Array.from(randomBytes(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
