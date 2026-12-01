import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentsEnv } from '../../helpers/documents-env.js';

async function publishedDoc(env, extra = {}) {
  const doc = await env.mgr.service.create(env.input({ reviewers: [env.sponsor.id], validatorId: env.sponsor.id, ...extra }));
  await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] });
  await env.adm.reviews.respond(doc.id, { decision: 'accepted', comment: 'OK', reviewerId: env.sponsor.id });
  await env.mgr.reviews.validate(doc.id, { decision: 'approved', comment: 'Validé' });
  return env.mgr.reviews.publish(doc.id, {});
}

test('un document publié ne se modifie pas directement ; une nouvelle version exige un motif et conserve l’historique', async () => {
  const env = await documentsEnv();
  const published = await publishedDoc(env);
  assert.equal(published.status, 'published');
  await assert.rejects(env.mgr.service.update(published.id, { title: 'Autre titre' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.versions.createVersion(published.id, { reason: ' ' }), env.rejects('E_VALIDATION'));
  const next = await env.mgr.versions.createVersion(published.id, { reason: 'Mise à jour du périmètre' });
  assert.deepEqual([next.version, next.status, next.isLatest, next.publishedAt, next.validation], ['1.1', 'draft', true, null, null]);
  assert.equal(next.versions.length, 1);
  assert.deepEqual(
    [next.versions[0].version, next.versions[0].status, next.versions[0].reason],
    ['1.0', 'published', 'Mise à jour du périmètre'],
  );
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.version' && e.reason === 'Mise à jour du périmètre'));
  const major = await env.mgr.versions
    .createVersion((await env.mgr.reviews.requestReview(next.id, { reviewerIds: [env.sponsor.id] })).id, { reason: 'x' })
    .catch((e) => e);
  assert.equal(major.code, 'E_VALIDATION', 'seule une version publiée ou validée peut être versionnée');
});

test('historique, comparaison des métadonnées entre deux versions, restauration non destructive', async () => {
  const env = await documentsEnv();
  const published = await publishedDoc(env, { tags: ['v1'], description: 'Première version' });
  const v11 = await env.mgr.versions.createVersion(published.id, { reason: 'Évolution' });
  await env.mgr.service.update(v11.id, { description: 'Deuxième version', tags: ['v1', 'v2'], checksum: `sha256:${'b'.repeat(64)}` });
  const history = await env.usr.versions.history(published.id);
  assert.deepEqual(
    history.map((v) => v.version),
    ['1.1', '1.0'],
    'version courante en tête',
  );
  assert.equal(history[0].current, true);
  const diff = await env.usr.versions.compare(published.id, '1.0', '1.1');
  assert.deepEqual(
    diff.map((d) => d.field),
    ['checksum', 'description', 'tags'],
  );
  const restored = await env.mgr.versions.restore(published.id, '1.0', { reason: 'Retour à la version validée' });
  assert.deepEqual([restored.version, restored.status, restored.description, restored.tags], ['1.2', 'draft', 'Première version', ['v1']]);
  assert.deepEqual(
    restored.versions.map((v) => v.version),
    ['1.0', '1.1'],
    'aucune version n’est perdue',
  );
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.restore'));
  await assert.rejects(env.mgr.versions.restore(published.id, '9.9', { reason: 'x' }), env.rejects('E_NOT_FOUND'));
});

test('verrouillage : un seul éditeur à la fois, déverrouillage par le détenteur ou l’Administrateur, bail expiré repris', async () => {
  const env = await documentsEnv();
  const doc = await env.mgr.service.create(env.input());
  const locked = await env.mgr.service.lock(doc.id);
  assert.equal(locked.lock.byId, 'usr_MANAGER');
  await assert.rejects(env.adm.service.lock(doc.id), env.rejects('E_LOCKED'));
  await assert.rejects(env.adm.service.update(doc.id, { title: 'Pris' }), env.rejects('E_LOCKED'));
  await assert.rejects(env.docs('manager', 'usr_AUTRE').service.unlock(doc.id), env.rejects('E_FORBIDDEN'));
  await env.mgr.service.update(doc.id, { title: 'Édité par le détenteur' });
  await env.mgr.service.unlock(doc.id);
  assert.equal((await env.adm.service.get(doc.id)).lock, null);
  await env.mgr.service.lock(doc.id);
  await env.adm.service.unlock(doc.id, { force: true });
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.unlock'));
  // Bail expiré : un autre éditeur peut reprendre le verrou.
  await env.mgr.service.lock(doc.id);
  env.clock.t += 31 * 60_000;
  assert.equal((await env.adm.service.lock(doc.id)).lock.byId, 'usr_ADMIN');
});
