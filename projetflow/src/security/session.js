/**
 * Session locale (IndexedDB). L'enregistrement ne contient ni mot de passe, ni hachage, ni jeton,
 * ni rôle faisant foi : le rôle est relu depuis le compte à la restauration.
 * L'état courant est aussi tenu en mémoire pour des contrôles synchrones (routeur, permissions).
 */
import { AppError } from '../core/errors.js';
import { randomToken } from './crypto.js';

export const LIMITS = Object.freeze({ minMs: 60_000, maxMs: 24 * 3_600_000 });
export const DEFAULT_IDLE_MS = 30 * 60_000;
export const DEFAULT_MAX_MS = 8 * 3_600_000;

const KEY = 'current';
const CONFIG_KEY = 'session-config';
const inRange = (ms) => Number.isFinite(ms) && ms >= LIMITS.minMs && ms <= LIMITS.maxMs;

export function createSessionManager({ kv, prefs, now = Date.now } = {}) {
  if (!kv || !prefs) throw new Error('createSessionManager : les stockages kv et prefs sont requis');
  let current = null;
  let config = { idleTimeoutMs: DEFAULT_IDLE_MS, maxLifetimeMs: DEFAULT_MAX_MS };

  const validate = ({ idleTimeoutMs, maxLifetimeMs }) => {
    if (!inRange(idleTimeoutMs) || !inRange(maxLifetimeMs) || idleTimeoutMs > maxLifetimeMs) {
      throw new AppError(
        'E_VALIDATION',
        'Les durées de session doivent être comprises entre 1 minute et 24 heures, l’inactivité ne dépassant pas la durée maximale.',
      );
    }
    return { idleTimeoutMs, maxLifetimeMs };
  };

  return {
    getConfig: () => ({ ...config }),
    async loadConfig() {
      const saved = await prefs.get(CONFIG_KEY);
      try {
        if (saved) config = validate(saved);
      } catch {
        /* préférences invalides : valeurs par défaut conservées */
      }
      return { ...config };
    },
    async setConfig(next) {
      config = validate(next);
      await prefs.set(CONFIG_KEY, config);
    },

    current: () => (current ? { ...current } : null),
    status() {
      if (!current) return 'none';
      const t = now();
      return t - current.lastActivityAt > config.idleTimeoutMs || t - current.issuedAt > config.maxLifetimeMs ? 'expired' : 'active';
    },

    async start({ userId, credentialsVersion }) {
      current = { sessionId: randomToken(16), userId, credentialsVersion, issuedAt: now(), lastActivityAt: now() };
      await kv.set(KEY, current);
      return { ...current };
    },
    async restore() {
      current = (await kv.get(KEY)) ?? null;
      if (current) {
        const { sessionId, userId, credentialsVersion, issuedAt, lastActivityAt } = current;
        current = { sessionId, userId, credentialsVersion, issuedAt, lastActivityAt }; // liste blanche
      }
      return this.current();
    },
    async touch() {
      if (this.status() !== 'active') return;
      current = { ...current, lastActivityAt: now() };
      await kv.set(KEY, current);
    },
    async setCredentialsVersion(version) {
      if (!current) return;
      current = { ...current, credentialsVersion: version };
      await kv.set(KEY, current);
    },
    async end() {
      current = null;
      await kv.delete(KEY);
    },
  };
}
