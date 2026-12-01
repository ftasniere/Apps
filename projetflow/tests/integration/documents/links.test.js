import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentsEnv } from '../../helpers/documents-env.js';

async function world(env) {
  const risk = await env.mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    probability: 3,
    impact: 4,
    ownerId: env.manager.id,
  });
  const decision = await env.mgr.governance.decisions.create(env.project.id, { subject: 'Hébergeur' });
  const { task } = await env.mgr.planning.service.createTask(env.project.id, { name: 'Analyse', durationDays: 3 });
  const { milestone } = await env.mgr.planning.service.createMilestone(env.project.id, { name: 'Go', mode: 'manual', date: '2026-06-01' });
  return { risk, decision, task, milestone };
}

test('lien d’un document à un projet, un jalon, un risque, une décision, une tâche, un livrable', async () => {
  const env = await documentsEnv();
  const { risk, decision, task, milestone } = await world(env);
  const deliverable = (await env.mgr.projects.service.get(env.project.id)).deliverables[0];
  const doc = await env.mgr.service.create(env.input());
  for (const link of [
    { type: 'project', id: env.project.id },
    { type: 'milestone', id: milestone.id },
    { type: 'risk', id: risk.id },
    { type: 'decision', id: decision.id },
    { type: 'task', id: task.id },
    { type: 'deliverable', id: deliverable.id },
  ])
    await env.mgr.links.link(doc.id, link);
  const stored = await env.usr.service.get(doc.id);
  assert.equal(stored.linkedEntities.length, 6);
  assert.ok(env.sharedAudit().filter((e) => e.action === 'document.link').length >= 6);
  // Navigation croisée : documents liés vus depuis chaque objet.
  for (const [type, id] of [
    ['risk', risk.id],
    ['decision', decision.id],
    ['milestone', milestone.id],
    ['task', task.id],
    ['project', env.project.id],
  ])
    assert.deepEqual(
      (await env.usr.links.forEntity(type, id)).map((d) => d.id),
      [doc.id],
      type,
    );
  assert.deepEqual(await env.usr.links.forEntity('risk', 'rsk_absent'), []);
});

test('sélecteur et description des liens : libellés lisibles et itinéraires vers les autres modules', async () => {
  const env = await documentsEnv();
  const { risk, decision, milestone } = await world(env);
  const doc = await env.mgr.service.create(env.input());
  const candidates = await env.mgr.links.candidates(env.project.id);
  for (const type of ['project', 'deliverable', 'task', 'milestone', 'risk', 'decision'])
    assert.ok(
      candidates.some((c) => c.type === type),
      `candidat « ${type} »`,
    );
  await env.mgr.links.link(doc.id, { type: 'risk', id: risk.id });
  await env.mgr.links.link(doc.id, { type: 'decision', id: decision.id });
  await env.mgr.links.link(doc.id, { type: 'milestone', id: milestone.id });
  const described = await env.usr.links.describe(doc.id);
  assert.deepEqual(
    described.map((d) => [d.type, d.label, d.route, d.missing]),
    [
      ['risk', 'Fournisseur défaillant', `/projets/${env.project.id}/gouvernance/risques`, false],
      ['decision', 'Hébergeur', `/projets/${env.project.id}/gouvernance/decisions`, false],
      ['milestone', 'Go', `/projets/${env.project.id}/planning/tableau`, false],
    ],
  );
});

test('un lien vers un objet inexistant, d’un autre projet ou en double est refusé', async () => {
  const env = await documentsEnv();
  const { risk } = await world(env);
  const doc = await env.mgr.service.create(env.input());
  await assert.rejects(env.mgr.links.link(doc.id, { type: 'risk', id: 'rsk_absent' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.links.link(doc.id, { type: 'alien', id: 'x' }), env.rejects('E_VALIDATION'));
  await env.mgr.links.link(doc.id, { type: 'risk', id: risk.id });
  await assert.rejects(env.mgr.links.link(doc.id, { type: 'risk', id: risk.id }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.usr.links.link(doc.id, { type: 'risk', id: risk.id }), env.rejects('E_FORBIDDEN'));
  await env.mgr.links.unlink(doc.id, { type: 'risk', id: risk.id });
  assert.deepEqual((await env.usr.service.get(doc.id)).linkedEntities, []);
});

test('documents orphelins : sans aucun lien', async () => {
  const env = await documentsEnv();
  const { risk } = await world(env);
  const linked = await env.mgr.service.create(env.input({ title: 'Lié' }));
  const orphan = await env.mgr.service.create(env.input({ title: 'Orphelin' }));
  await env.mgr.links.link(linked.id, { type: 'risk', id: risk.id });
  assert.deepEqual(
    (await env.usr.links.orphans()).map((d) => d.id),
    [orphan.id],
  );
  assert.deepEqual(
    (await env.usr.links.orphans(env.project.id)).map((d) => d.id),
    [orphan.id],
  );
});

test('confidentialité et visibilité : un Utilisateur ne voit ni les documents restreints, ni ceux d’un projet réservé', async () => {
  const env = await documentsEnv();
  const open = await env.mgr.service.create(env.input({ title: 'Ouvert' }));
  const restricted = await env.mgr.service.create(env.input({ title: 'Restreint', confidentiality: 'restricted' }));
  const secret = await env.mgr.service.create(env.input({ title: 'Secret', confidentiality: 'confidential', authorId: env.sponsor.id }));
  assert.deepEqual(
    (await env.usr.service.list({})).items.map((d) => d.id),
    [open.id],
  );
  await assert.rejects(env.usr.service.get(restricted.id), env.rejects('E_NOT_FOUND'));
  assert.equal((await env.mgr.service.list({})).total, 2, 'le Gestionnaire non impliqué ne voit pas le confidentiel');
  assert.equal((await env.adm.service.list({})).total, 3);
  await assert.rejects(env.mgr.service.get(secret.id), env.rejects('E_NOT_FOUND'));
  // Projet réservé aux Gestionnaires : documents invisibles pour l’Utilisateur.
  await env.mgr.projects.service.update(env.project.id, { visibility: 'managers' });
  assert.equal((await env.usr.service.list({})).total, 0);
  await assert.rejects(env.usr.service.get(open.id), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.mgr.service.setConfidentiality(open.id, 'inconnu', 'x'), env.rejects('E_VALIDATION'));
  const changed = await env.mgr.service.setConfidentiality(open.id, 'restricted', 'Contrat sensible');
  assert.equal(changed.confidentiality, 'restricted');
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.confidentiality'));
});
