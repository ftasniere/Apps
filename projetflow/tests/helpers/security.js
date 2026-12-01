/** Helpers de test : environnement de sécurité complet, horloge simulée, IndexedDB en mémoire. */
import { IDBFactory } from 'fake-indexeddb';
import { openLocalDb, kv, STORE } from '../../src/core/idb.js';
import { newId } from '../../src/core/ids.js';
import { hashPassword, generateTemporaryPassword } from '../../src/security/crypto.js';
import { createAuditLog, createMemoryAuditSink } from '../../src/security/audit.js';
import { createMemoryAccountStore } from '../../src/security/account-store.js';
import { createAccountService } from '../../src/security/accounts.js';
import { createLockout } from '../../src/security/lockout.js';
import { createSessionManager } from '../../src/security/session.js';
import { createAuthService } from '../../src/security/auth.js';

export const TEST_ITERATIONS = 1000;

/** Mot de passe aléatoire, généré à l'exécution : aucun secret littéral dans les tests. */
export const randomPassword = () => generateTemporaryPassword(20);

export function makeClock(start = '2026-03-02T09:00:00Z') {
  return {
    t: Date.parse(start),
    now() {
      return this.t;
    },
    advance(ms) {
      this.t += ms;
    },
  };
}

export async function makeEnv({
  iterations = TEST_ITERATIONS,
  factory = new IDBFactory(),
  clock = makeClock(),
  accountStore = createMemoryAccountStore(),
} = {}) {
  const now = () => clock.t;
  const db = await openLocalDb(factory);
  const kvs = Object.fromEntries(Object.entries(STORE).map(([key, name]) => [key, kv(db, name)]));
  const sink = createMemoryAuditSink();
  const audit = createAuditLog({ sink, now });
  const lockout = createLockout({ kv: kvs.lockouts, now });
  const accounts = createAccountService({ store: accountStore, audit, lockout, now, iterations });
  const session = createSessionManager({ kv: kvs.session, prefs: kvs.preferences, now });
  const auth = createAuthService({ accountStore, accounts, session, lockout, audit, now, iterations });
  return { factory, clock, now, db, kvs, sink, audit, accountStore, accounts, lockout, session, auth, iterations };
}

/** Insère directement un compte actif (sans passer par l'administration). */
export async function seedAccount(
  env,
  { roleId = 'manager', login = `${roleId}.test`, displayName = `Compte ${roleId} (test)`, password = randomPassword(), extra = {} } = {},
) {
  const at = new Date(env.now()).toISOString();
  const account = {
    id: newId('usr'),
    login,
    displayName,
    roleId,
    status: 'active',
    passwordHash: await hashPassword(password, { iterations: env.iterations }),
    mustChangePassword: false,
    credentialsVersion: 1,
    createdAt: at,
    updatedAt: at,
    ...extra,
  };
  await env.accountStore.put(account);
  return { account, password };
}

export const actorOf = (account) => ({ id: account.id, roleId: account.roleId });
export const actions = (env) => env.sink.list().map((e) => e.action);
