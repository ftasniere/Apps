/**
 * Service de gestion des comptes (création, rôles, statut, réinitialisation, mot de passe).
 * Toute opération d'administration vérifie la permission de l'acteur (jamais l'interface seule)
 * et est journalisée. Les mots de passe ne sont jamais conservés en clair ni journalisés.
 */
import { AppError } from '../core/errors.js';
import { newId } from '../core/ids.js';
import { assertCan } from './permissions.js';
import { ACCOUNT_ROLES } from './roles.js';
import { PBKDF2_ITERATIONS, generateTemporaryPassword, hashPassword, verifyPassword } from './crypto.js';

export const MIN_PASSWORD_LENGTH = 12;
export const TEMP_PASSWORD_TTL_MS = 24 * 3_600_000;
const LOGIN_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/;

export const normalizeLogin = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

/** @returns {string[]} messages d'erreur (vide si le mot de passe est acceptable) */
export function checkPasswordPolicy(password, login = '') {
  const errors = [];
  if (typeof password !== 'string' || [...password].length < MIN_PASSWORD_LENGTH) {
    errors.push(`Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`);
  }
  if (login && typeof password === 'string' && password.toLowerCase() === normalizeLogin(login)) {
    errors.push('Le mot de passe ne doit pas être identique à l’identifiant.');
  }
  return errors;
}

const validation = (messages) => new AppError('E_VALIDATION', [].concat(messages).join(' '));
const toPublic = ({ passwordHash: _omitted, ...rest }) => rest;

export function createAccountService({ store, audit, lockout, now = Date.now, iterations = PBKDF2_ITERATIONS }) {
  const stamp = () => new Date(now()).toISOString();

  async function activeAdmins() {
    return (await store.list()).filter((a) => a.roleId === 'admin' && a.status === 'active');
  }

  async function load(id) {
    const account = await store.get(id);
    if (!account) throw new AppError('E_NOT_FOUND', 'Compte introuvable.');
    return account;
  }

  async function assertNotLastAdmin(account) {
    if (account.roleId === 'admin' && account.status === 'active' && (await activeAdmins()).length <= 1) {
      throw new AppError('E_LAST_ADMIN', 'Impossible : il doit rester au moins un administrateur actif.');
    }
  }

  async function checkIdentity({ login, displayName }) {
    const key = normalizeLogin(login);
    if (!LOGIN_PATTERN.test(key))
      throw validation('L’identifiant doit comporter 3 à 64 caractères (lettres, chiffres, point, tiret, souligné).');
    if (!String(displayName ?? '').trim() || String(displayName).length > 80)
      throw validation('Le nom affiché est obligatoire (80 caractères maximum).');
    if (await store.getByLogin(key)) throw new AppError('E_DUPLICATE_LOGIN', 'Cet identifiant est déjà utilisé.');
    return key;
  }

  async function newAccount({ login, displayName, roleId, passwordHash, temporary }) {
    return {
      id: newId('usr', { now: now() }),
      login,
      displayName: String(displayName).trim(),
      roleId,
      status: 'active',
      passwordHash,
      mustChangePassword: temporary,
      ...(temporary ? { temporaryPasswordExpiresAt: new Date(now() + TEMP_PASSWORD_TTL_MS).toISOString() } : {}),
      credentialsVersion: 1,
      createdAt: stamp(),
      updatedAt: stamp(),
    };
  }

  return {
    async needsBootstrap() {
      return (await activeAdmins()).length === 0;
    },

    /** Première configuration : crée le premier administrateur (uniquement si aucun n'est actif). */
    async bootstrapAdmin({ login, displayName, password }) {
      if (!(await this.needsBootstrap())) throw new AppError('E_FORBIDDEN', 'La première configuration est déjà effectuée.');
      const key = await checkIdentity({ login, displayName });
      const problems = checkPasswordPolicy(password, key);
      if (problems.length) throw validation(problems);
      const account = await newAccount({
        login: key,
        displayName,
        roleId: 'admin',
        passwordHash: await hashPassword(password, { iterations }),
        temporary: false,
      });
      await store.put(account);
      await audit.record({
        action: 'account.create',
        actorId: account.id,
        objectType: 'user',
        objectId: account.id,
        newValue: { roleId: 'admin', login: key },
        reason: 'première configuration',
      });
      return toPublic(account);
    },

    async listAccounts(actor) {
      assertCan(actor?.roleId, 'users.manage');
      return (await store.list()).map(toPublic).sort((a, b) => a.login.localeCompare(b.login));
    },

    /** @returns {Promise<{ account: object, temporaryPassword: string }>} le mot de passe n'est retourné qu'une fois */
    async createAccount(actor, { login, displayName, roleId }) {
      assertCan(actor?.roleId, 'users.manage');
      if (!ACCOUNT_ROLES.includes(roleId)) throw validation('Le rôle doit être Gestionnaire ou Administrateur.');
      const key = await checkIdentity({ login, displayName });
      const temporaryPassword = generateTemporaryPassword();
      const account = await newAccount({
        login: key,
        displayName,
        roleId,
        passwordHash: await hashPassword(temporaryPassword, { iterations }),
        temporary: true,
      });
      await store.put(account);
      await audit.record({
        action: 'account.create',
        actorId: actor.id,
        objectType: 'user',
        objectId: account.id,
        newValue: { roleId, login: key },
      });
      return { account: toPublic(account), temporaryPassword };
    },

    async setRole(actor, userId, roleId) {
      assertCan(actor?.roleId, 'users.manage');
      if (!ACCOUNT_ROLES.includes(roleId)) throw validation('Le rôle doit être Gestionnaire ou Administrateur.');
      const account = await load(userId);
      if (account.roleId === roleId) return toPublic(account);
      if (roleId !== 'admin') await assertNotLastAdmin(account);
      const updated = { ...account, roleId, credentialsVersion: account.credentialsVersion + 1, updatedAt: stamp() };
      await store.put(updated);
      await audit.record({
        action: 'role.change',
        actorId: actor.id,
        objectType: 'user',
        objectId: userId,
        oldValue: { roleId: account.roleId },
        newValue: { roleId },
      });
      return toPublic(updated);
    },

    async setStatus(actor, userId, status) {
      assertCan(actor?.roleId, 'users.manage');
      if (!['active', 'disabled'].includes(status)) throw validation('Statut invalide.');
      const account = await load(userId);
      if (account.status === status) return toPublic(account);
      if (status === 'disabled') await assertNotLastAdmin(account);
      const updated = { ...account, status, credentialsVersion: account.credentialsVersion + 1, updatedAt: stamp() };
      await store.put(updated);
      await audit.record({
        action: status === 'disabled' ? 'account.disable' : 'account.enable',
        actorId: actor.id,
        objectType: 'user',
        objectId: userId,
        oldValue: { status: account.status },
        newValue: { status },
      });
      return toPublic(updated);
    },

    /** Réinitialisation par l'Administrateur : mot de passe temporaire, changement obligatoire. */
    async resetPassword(actor, userId) {
      assertCan(actor?.roleId, 'users.manage');
      const account = await load(userId);
      const temporaryPassword = generateTemporaryPassword();
      const updated = {
        ...account,
        passwordHash: await hashPassword(temporaryPassword, { iterations }),
        mustChangePassword: true,
        temporaryPasswordExpiresAt: new Date(now() + TEMP_PASSWORD_TTL_MS).toISOString(),
        credentialsVersion: account.credentialsVersion + 1,
        updatedAt: stamp(),
      };
      await store.put(updated);
      await lockout?.reset(account.login);
      await audit.record({
        action: 'password.reset',
        actorId: actor.id,
        objectType: 'user',
        objectId: userId,
        newValue: { mustChangePassword: true },
      });
      return { account: toPublic(updated), temporaryPassword };
    },

    async changeOwnPassword(actor, currentPassword, newPassword) {
      assertCan(actor?.roleId, 'account.change-own-password');
      const account = await load(actor.id);
      if (!(await verifyPassword(currentPassword, account.passwordHash)))
        throw new AppError('E_AUTH_INVALID', 'Le mot de passe actuel est incorrect.');
      const problems = checkPasswordPolicy(newPassword, account.login);
      if (newPassword === currentPassword) problems.push('Le nouveau mot de passe doit être différent de l’actuel.');
      if (problems.length) throw validation(problems);
      const { temporaryPasswordExpiresAt: _expired, ...rest } = account;
      const updated = {
        ...rest,
        passwordHash: await hashPassword(newPassword, { iterations }),
        mustChangePassword: false,
        credentialsVersion: account.credentialsVersion + 1,
        updatedAt: stamp(),
      };
      await store.put(updated);
      await audit.record({ action: 'password.change', actorId: account.id, objectType: 'user', objectId: account.id });
      return toPublic(updated);
    },
  };
}
