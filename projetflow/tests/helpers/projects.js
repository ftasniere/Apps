import { readyEnv } from './onedrive.js';
import { can, assertCan } from '../../src/security/permissions.js';
import { createAuditLog, createMemoryAuditSink, createForwardingAuditSink } from '../../src/security/audit.js';
import { createProjects, forwardToSharedAudit } from '../../src/composition/projects.js';
import { parseEnvelope } from '../../src/data/envelope.js';

/** Authentification simulée : mêmes règles de droits que l'application (permissions.js). */
export const fakeAuth = (role, userId = `usr_${role.toUpperCase()}`) => ({
  state: () => ({ profile: role, user: role === 'user' ? null : { id: userId, login: role }, mustChangePassword: false }),
  can: (permission, resource) => can(role, permission, resource),
  assertCan: (permission, resource) => assertCan(role, permission, resource),
});

/** Dossier de données prêt (faux système de fichiers) + modules projets pour chaque profil. */
export async function makeProjectEnv(options = {}) {
  const env = await readyEnv(options);
  const memory = createMemoryAuditSink();
  const engine = env.onedrive.engine;
  const shared = createProjects({ engine, auth: fakeAuth('admin'), audit: { record: async () => {} }, now: env.now }).sharedAuditSink;
  const audit = createAuditLog({
    sink: createForwardingAuditSink({ local: memory, remote: shared, shouldForward: forwardToSharedAudit }),
    now: env.now,
  });
  const as = (role, userId) => createProjects({ engine, auth: fakeAuth(role, userId), audit, now: env.now });
  const disk = (name) => parseEnvelope(env.mockFs.getFileText(env.root, name));
  return {
    ...env,
    engine,
    memory,
    audit,
    as,
    disk,
    localActions: () => memory.list().map((e) => e.action),
    sharedAudit: () => disk('audit.json').entries,
  };
}

/** Deux personnes (chef de projet, sponsor) créées par l'Administrateur. */
export async function seededEnv(options = {}) {
  const env = await makeProjectEnv(options);
  const admin = env.as('admin');
  const { resource: manager } = await admin.service.createResource({ displayName: 'Alex Exemple', title: 'Chef de projet' });
  const { resource: sponsor } = await admin.service.createResource({ displayName: 'Sam Exemple', title: 'Directeur' });
  return { ...env, admin, manager, sponsor };
}
