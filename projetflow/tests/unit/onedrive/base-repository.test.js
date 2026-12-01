import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readyEnv } from '../../helpers/onedrive.js';
import { createRepository } from '../../../src/data/repositories/base-repository.js';
import { AppError } from '../../../src/core/errors.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

function repoFor(env, { canWrite = true } = {}) {
  const asserted = [];
  return {
    asserted,
    repo: createRepository({
      domain: 'tasks',
      collection: 'tasks',
      prefix: 'tsk',
      engine: env.onedrive.engine,
      assertCan: (permission) => {
        asserted.push(permission);
        if (permission === 'projects.update' && !canWrite) throw new AppError('E_FORBIDDEN', 'Action non autorisée pour votre profil.');
      },
      permissions: { read: 'projects.read', write: 'projects.update' },
      actorId: () => 'usr_TEST',
      now: env.now,
    }),
  };
}

test('création : identifiant stable, horodatage, auteur ; lecture', async () => {
  const env = await readyEnv();
  const { repo } = repoFor(env);
  const { entity } = await repo.create({ name: 'Concevoir' });
  assert.match(entity.id, /^tsk_[0-9A-Z]{26}$/);
  assert.equal(entity.createdBy, 'usr_TEST');
  assert.equal((await repo.get(entity.id)).name, 'Concevoir');
  assert.equal((await repo.list()).length, 1);
  assert.equal(parseEnvelope(env.mockFs.getFileText(env.root, 'tasks.json')).tasks.length, 1);
});

test('mise à jour partielle ; entité inconnue → E_NOT_FOUND', async () => {
  const env = await readyEnv();
  const { repo } = repoFor(env);
  const { entity } = await repo.create({ name: 'A', progress: 0 });
  await repo.update(entity.id, { progress: 50 });
  assert.deepEqual([(await repo.get(entity.id)).name, (await repo.get(entity.id)).progress], ['A', 50]);
  await assert.rejects(
    () => repo.update('tsk_NOPE', { progress: 1 }),
    (e) => e.code === 'E_NOT_FOUND',
  );
});

test('suppression logique : conservée, masquée par défaut', async () => {
  const env = await readyEnv();
  const { repo } = repoFor(env);
  const { entity } = await repo.create({ name: 'A' });
  await repo.remove(entity.id, { reason: 'doublon' });
  assert.equal((await repo.list()).length, 0);
  const all = await repo.list({ includeDeleted: true });
  assert.equal(all.length, 1);
  assert.equal(all[0].deletedBy, 'usr_TEST');
  assert.ok(all[0].deletedAt);
});

test('les droits sont vérifiés avant toute écriture, jamais avant la lecture seule', async () => {
  const env = await readyEnv();
  const { repo, asserted } = repoFor(env, { canWrite: false });
  await repo.list();
  assert.deepEqual(asserted, ['projects.read']);
  await assert.rejects(
    () => repo.create({ name: 'X' }),
    (e) => e.code === 'E_FORBIDDEN',
  );
  assert.equal(parseEnvelope(env.mockFs.getFileText(env.root, 'tasks.json')).tasks.length, 0);
});

test('hors ligne : la création est mise en file et visible localement', async () => {
  const env = await readyEnv();
  const { repo } = repoFor(env);
  env.mockFs.setPermission(env.root, 'prompt');
  const res = await repo.create({ name: 'Hors ligne' });
  assert.equal(res.status, 'queued');
  assert.equal((await repo.list()).length, 1);
});
