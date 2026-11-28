/**
 * Identifiants : préfixe de type + ULID (48 bits de temps + 80 bits aléatoires, Crockford base32).
 * Triables par date, générables hors ligne ; monotones au sein d'une même milliseconde.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MASK_80 = (1n << 80n) - 1n;

let lastTime = -1;
let lastRandom = 0n;

const encode = (value, length) => {
  let out = '';
  let v = value;
  for (let i = 0; i < length; i += 1) {
    out = ALPHABET[Number(v & 31n)] + out;
    v >>= 5n;
  }
  return out;
};

const defaultRandom = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

/**
 * @param {string} prefix ex. « usr », « aud », « prj »
 * @param {{ now?: number, random?: (n: number) => Uint8Array }} [options]
 */
export function newId(prefix, { now = Date.now(), random = defaultRandom } = {}) {
  let rnd = BigInt(`0x${Array.from(random(10), (b) => b.toString(16).padStart(2, '0')).join('')}`);
  if (now === lastTime) rnd = (lastRandom + 1n) & MASK_80;
  lastTime = now;
  lastRandom = rnd;
  return `${prefix}_${encode(BigInt(now), 10)}${encode(rnd, 16)}`;
}
