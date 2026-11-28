/**
 * Verrouillage progressif par identifiant. Compteurs stockés localement :
 * c'est un frein (contournable en vidant IndexedDB ou depuis un autre appareil), pas une garantie.
 */
export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_DELAYS_MS = Object.freeze([30_000, 60_000, 300_000, 900_000, 3_600_000]);
const DECAY_MS = 24 * 3_600_000;

export function createLockout({ kv, now = Date.now } = {}) {
  if (!kv) throw new Error('createLockout : un stockage kv est requis');

  async function read(key) {
    const record = (await kv.get(key)) ?? { failures: 0, lastFailureAt: 0, lockedUntil: 0 };
    return now() - record.lastFailureAt > DECAY_MS ? { failures: 0, lastFailureAt: 0, lockedUntil: 0 } : record;
  }

  const status = (record) => ({ locked: now() < record.lockedUntil, retryAfterMs: Math.max(0, record.lockedUntil - now()) });

  return {
    async check(key) {
      return status(await read(key));
    },
    async fail(key) {
      const record = await read(key);
      const failures = record.failures + 1;
      const delay =
        failures >= LOCKOUT_THRESHOLD ? LOCKOUT_DELAYS_MS[Math.min(failures - LOCKOUT_THRESHOLD, LOCKOUT_DELAYS_MS.length - 1)] : 0;
      const next = { failures, lastFailureAt: now(), lockedUntil: delay ? now() + delay : 0 };
      await kv.set(key, next);
      return status(next);
    },
    reset: (key) => kv.delete(key),
  };
}
