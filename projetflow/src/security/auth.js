/**
 * Authentification et état de session applicatif.
 * Limite assumée : application sans serveur, donc contrôle côté client. La barrière réelle reste
 * le partage du dossier OneDrive ; ici : hachage, verrouillage, expiration, audit, moindre privilège.
 */
import { AppError } from '../core/errors.js';
import { formatDuration } from '../core/format.js';
import { assertCan, can } from './permissions.js';
import { DEFAULT_ROLE } from './roles.js';
import { PBKDF2_ITERATIONS, hashPassword, needsRehash, verifyPassword } from './crypto.js';
import { normalizeLogin } from './accounts.js';

const ANONYMOUS = Object.freeze({ profile: DEFAULT_ROLE, user: null, mustChangePassword: false });
const ACTIVITY_THROTTLE_MS = 5_000;
// Calcul factice pour les identifiants inconnus : même coût, pas d'énumération par le temps de réponse.
const DECOY_INPUT = 'identifiant-inconnu-calcul-factice';

const invalid = () => new AppError('E_AUTH_INVALID', 'Identifiant ou mot de passe incorrect.');
const userView = ({ id, login, displayName, roleId }) => Object.freeze({ id, login, displayName, roleId });

export function createAuthService({ accountStore, accounts, session, lockout, audit, now = Date.now, iterations = PBKDF2_ITERATIONS }) {
  let state = ANONYMOUS;
  let dummy = null;
  const listeners = new Set();
  const pending = new Set();

  const track = (promise) => {
    const tracked = promise.catch(() => {}).finally(() => pending.delete(tracked));
    pending.add(tracked);
  };
  const setState = (next, reason) => {
    state = Object.freeze(next);
    for (const listener of [...listeners]) listener(state, { reason });
  };
  const dummyRecord = async () => (dummy ??= await hashPassword(DECOY_INPUT, { iterations }));

  /** Expiration détectée de façon synchrone ; audit et nettoyage de session en arrière-plan. */
  function expireNow() {
    const userId = state.user.id;
    setState(ANONYMOUS, 'expired');
    track(
      (async () => {
        await audit.record({ action: 'session.expired', actorId: userId, objectType: 'user', objectId: userId });
        await session.end();
      })(),
    );
  }

  const hasExpired = () => {
    if (state.user && session.status() === 'expired') {
      expireNow();
      return true;
    }
    return false;
  };

  return {
    state: () => state,
    idle: () => Promise.all([...pending]),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Permission effective (synchrone). Sans effet de bord hors expiration de session. */
    can(permission, resource) {
      if (hasExpired()) return false;
      if (state.mustChangePassword && permission !== 'account.change-own-password') return false;
      return can(state.profile, permission, resource);
    },
    assertCan(permission, resource) {
      if (hasExpired()) throw new AppError('E_SESSION_EXPIRED', 'Votre session a expiré. Reconnectez-vous.');
      if (state.mustChangePassword && permission !== 'account.change-own-password') {
        throw new AppError('E_FORBIDDEN', 'Vous devez d’abord changer votre mot de passe.');
      }
      assertCan(state.profile, permission, resource);
    },
    checkExpiry: hasExpired,

    /** Signale une activité (limitée à une écriture toutes les 5 s). */
    async noteActivity() {
      if (!state.user || hasExpired()) return;
      const current = session.current();
      if (current && now() - current.lastActivityAt >= ACTIVITY_THROTTLE_MS) await session.touch();
    },

    /** @throws {AppError} E_AUTH_INVALID | E_AUTH_LOCKED | E_AUTH_TEMP_EXPIRED */
    async login({ roleId, login, password }) {
      const key = normalizeLogin(login);
      const attempt = { objectType: 'login-attempt', objectId: key.slice(0, 64) };

      const lock = await lockout.check(key);
      if (lock.locked) {
        await audit.record({ action: 'login.locked', actorId: null, ...attempt, reason: 'compte verrouillé' });
        throw new AppError('E_AUTH_LOCKED', `Trop de tentatives. Réessayez dans ${formatDuration(lock.retryAfterMs)}.`, {
          details: { retryAfterMs: lock.retryAfterMs },
        });
      }

      const account = await accountStore.getByLogin(key);
      const passwordOk = await verifyPassword(password, account?.passwordHash ?? (await dummyRecord()));
      const eligible = Boolean(account) && account.status === 'active' && account.roleId === roleId;

      if (!passwordOk || !eligible) {
        await lockout.fail(key);
        await audit.record({ action: 'login.failure', actorId: null, ...attempt, reason: 'identifiants invalides' });
        throw invalid();
      }
      if (account.mustChangePassword && account.temporaryPasswordExpiresAt && Date.parse(account.temporaryPasswordExpiresAt) <= now()) {
        await audit.record({
          action: 'login.failure',
          actorId: account.id,
          objectType: 'user',
          objectId: account.id,
          reason: 'mot de passe temporaire expiré',
        });
        throw new AppError(
          'E_AUTH_TEMP_EXPIRED',
          'Le mot de passe temporaire a expiré. Demandez une réinitialisation à un administrateur.',
        );
      }

      await lockout.reset(key);
      let current = account;
      if (needsRehash(account.passwordHash, iterations)) {
        current = { ...account, passwordHash: await hashPassword(password, { iterations }) };
        await accountStore.put(current);
      }
      await session.start({ userId: current.id, credentialsVersion: current.credentialsVersion });
      setState({ profile: current.roleId, user: userView(current), mustChangePassword: Boolean(current.mustChangePassword) }, 'login');
      await audit.record({ action: 'login.success', actorId: current.id, objectType: 'user', objectId: current.id });
      return state;
    },

    async logout() {
      if (!state.user) return;
      const userId = state.user.id;
      setState(ANONYMOUS, 'logout');
      await audit.record({ action: 'logout', actorId: userId, objectType: 'user', objectId: userId });
      await session.end();
    },

    /** Restaure la session persistée, après revalidation du compte (rôle relu depuis le compte). */
    async restore() {
      await session.loadConfig();
      const record = await session.restore();
      if (!record) return state;
      const drop = async (reason) => {
        await audit.record({ action: 'session.expired', actorId: record.userId, objectType: 'user', objectId: record.userId, reason });
        await session.end();
        return state;
      };
      if (session.status() === 'expired') return drop('session expirée');
      const account = await accountStore.get(record.userId);
      if (!account || account.status !== 'active' || account.credentialsVersion !== record.credentialsVersion)
        return drop('session invalidée');
      setState({ profile: account.roleId, user: userView(account), mustChangePassword: Boolean(account.mustChangePassword) }, 'restore');
      return state;
    },

    async changePassword(currentPassword, newPassword) {
      if (hasExpired()) throw new AppError('E_SESSION_EXPIRED', 'Votre session a expiré. Reconnectez-vous.');
      if (!state.user) throw new AppError('E_FORBIDDEN', 'Action non autorisée pour votre profil.');
      const updated = await accounts.changeOwnPassword({ id: state.user.id, roleId: state.profile }, currentPassword, newPassword);
      await session.setCredentialsVersion(updated.credentialsVersion);
      setState({ ...state, mustChangePassword: false }, 'password');
      return state;
    },
  };
}
