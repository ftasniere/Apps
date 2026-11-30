/** Liens entre modules : objets liés, via, projet, orphelins, suppressions logiques, réparation, droits. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integrationEnv } from '../../helpers/integration-env.js';
import { publishedCard } from '../../helpers/methodology-env.js';
import { sealEnvelope } from '../../../src/data/envelope.js';

const ids = (group) => group.map((x) => x.id);

test('document lié à un risque : visible depuis le risque, le document et le projet ; libellés relus à la source', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  await env.mgr.documents.links.link(w.doc.id, { type: 'risk', id: w.risk.id });
  const fromRisk = await env.mgr.entityLinks.related('risk', w.risk.id, { projectId: env.project.id });
  assert.deepEqual(ids(fromRisk.groups.documents), [w.doc.id]);
  assert.equal(fromRisk.groups.documents[0].relation, 'direct');
  assert.equal(fromRisk.groups.documents[0].label, 'Charte du projet');
  assert.equal(fromRisk.groups.documents[0].route.path, `/documents/${w.doc.id}`);
  const fromDoc = await env.mgr.entityLinks.related('document', w.doc.id);
  assert.deepEqual(ids(fromDoc.groups.risks), [w.risk.id]);
  assert.equal(fromDoc.groups.risks[0].label, 'Fournisseur défaillant');
  const fromProject = await env.mgr.entityLinks.related('project', env.project.id);
  for (const [group, id] of [
    ['documents', w.doc.id],
    ['communications', w.comm.id],
    ['meetings', w.meeting.id],
  ])
    assert.ok(ids(fromProject.groups[group]).includes(id), group);
  // Aucune copie : renommer le document est immédiatement visible depuis le risque.
  await env.mgr.documents.service.update(w.doc.id, { title: 'Charte révisée' });
  assert.equal((await env.mgr.entityLinks.related('risk', w.risk.id)).groups.documents[0].label, 'Charte révisée');
  assert.equal(JSON.stringify(env.disk('risks.json')).includes('Charte'), false, 'aucun libellé copié dans les risques');
});

test('communication liée à une décision et un jalon ; risque ↔ décision « via » un document commun', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  const comms = env.comm('manager', 'usr_MANAGER').communications;
  await comms.link(w.comm.id, { type: 'decision', id: w.decision.id });
  await comms.link(w.comm.id, { type: 'milestone', id: w.milestone.id });
  assert.deepEqual(ids((await env.mgr.entityLinks.related('decision', w.decision.id)).groups.communications), [w.comm.id]);
  assert.deepEqual(ids((await env.mgr.entityLinks.related('milestone', w.milestone.id)).groups.communications), [w.comm.id]);
  await env.mgr.documents.links.link(w.doc.id, { type: 'risk', id: w.risk.id });
  await env.mgr.documents.links.link(w.doc.id, { type: 'decision', id: w.decision.id });
  const risk = await env.mgr.entityLinks.related('risk', w.risk.id);
  const via = risk.groups.decisions.find((d) => d.id === w.decision.id);
  assert.equal(via.relation, 'via');
  assert.equal(via.via, 'Charte du projet');
});

test('réunion : actions → tâches, décisions → gouvernance, relations dans les deux sens', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  const meetings = env.comm('manager', 'usr_MANAGER').meetings;
  const withEntries = await meetings.update(w.meeting.id, {
    actions: [{ title: 'Relancer le fournisseur', ownerId: env.manager.id, dueDate: '2099-05-01' }],
    decisions: [{ subject: 'Valider le budget' }],
  });
  const task = await meetings.actionToTask(w.meeting.id, withEntries.actions[0].id);
  const decision = await meetings.decisionToGovernance(w.meeting.id, withEntries.decisions[0].id);
  const fromMeeting = await env.mgr.entityLinks.related('meeting', w.meeting.id);
  assert.deepEqual(ids(fromMeeting.groups.tasks), [task.id]);
  assert.deepEqual(ids(fromMeeting.groups.decisions), [decision.id]);
  assert.deepEqual(ids((await env.mgr.entityLinks.related('task', task.id)).groups.meetings), [w.meeting.id]);
  assert.deepEqual(ids((await env.mgr.entityLinks.related('decision', decision.id)).groups.meetings), [w.meeting.id]);
});

test('fiche méthode : objets créés depuis la fiche liés dans les deux sens ; recommandations contextuelles', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  const card = await publishedCard(env, { title: 'Analyse des risques', category: 'risks', phase: 'planning', keywords: ['risque'] });
  const task = await env.mgr.actions.createTask(card.id, env.project.id);
  const fromTask = await env.mgr.entityLinks.related('task', task.id);
  assert.deepEqual(ids(fromTask.groups.methods), [card.id]);
  const fromCard = await env.mgr.entityLinks.related('methodology', card.id);
  assert.deepEqual(ids(fromCard.groups.tasks), [task.id]);
  const fromRisk = await env.mgr.entityLinks.related('risk', w.risk.id);
  assert.ok(ids(fromRisk.recommended).includes(card.id), 'méthode de gestion des risques recommandée');
});

test('type historique « meeting » d’un lien de document : comité de pilotage résolu par son identifiant', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  const committee = await env.mgr.governance.meetings.create(env.project.id, { title: 'Comité de pilotage', date: '2099-05-01' });
  await env.mgr.documents.links.link(w.doc.id, { type: 'meeting', id: committee.id });
  const fromDoc = await env.mgr.entityLinks.related('document', w.doc.id);
  assert.deepEqual(ids(fromDoc.groups.committees), [committee.id]);
  assert.deepEqual(ids(fromDoc.groups.meetings), []);
  assert.deepEqual(await env.mgr.entityLinks.orphans(), []);
});

test('suppression logique : le lien reste, l’objet est signalé « supprimé », exclu des relations ; jamais de lien vers un objet supprimé à l’écriture', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  await env.mgr.documents.links.link(w.doc.id, { type: 'risk', id: w.risk.id });
  await env.mgr.governance.risks.remove(env.project.id, w.risk.id);
  const orphans = await env.mgr.entityLinks.orphans();
  assert.deepEqual(
    orphans.map((o) => [o.owner.id, o.target.id, o.reason]),
    [[w.doc.id, w.risk.id, 'deleted']],
  );
  assert.deepEqual(ids((await env.mgr.entityLinks.related('document', w.doc.id)).groups.risks), []);
  assert.equal((await env.mgr.entityLinks.resolve('risk', w.risk.id)).deleted, true);
  const other = await env.mgr.documents.service.create(env.docInput({ title: 'Autre' }));
  await assert.rejects(env.mgr.documents.links.link(other.id, { type: 'risk', id: w.risk.id }), (e) => e.code === 'E_VALIDATION');
  await assert.rejects(env.mgr.documents.links.link(other.id, { type: 'risk', id: 'rsk_inexistant' }), (e) => e.code === 'E_VALIDATION');
});

test('lien orphelin (objet inexistant dans le fichier) : détecté, réparé pour documents et communications, conservé pour l’historique méthode', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  const card = await publishedCard(env);
  await env.mgr.actions.createTask(card.id, env.project.id);
  const docs = env.disk('documents.json');
  docs.documents.find((d) => d.id === w.doc.id).linkedEntities = [{ type: 'risk', id: 'rsk_FANTOME' }];
  env.mockFs.setFile(env.root, 'documents.json', JSON.stringify(await sealEnvelope(docs, { now: Date.now(), updatedBy: 'usr_X' })));
  const comms = env.disk('communication.json');
  comms.communications.find((c) => c.id === w.comm.id).linkedEntities = [{ type: 'decision', id: 'dec_FANTOME' }];
  env.mockFs.setFile(env.root, 'communication.json', JSON.stringify(await sealEnvelope(comms, { now: Date.now(), updatedBy: 'usr_X' })));
  await env.mgr.planning.service.deleteTask(
    (await env.mgr.planning.service.load(env.project.id)).tasks.find((t) => t.name === 'Registre des risques').id,
    { reason: 'test' },
  );
  await env.engine.refresh();
  const found = await env.mgr.entityLinks.orphans();
  assert.deepEqual(found.map((o) => o.reason).sort(), ['deleted', 'missing', 'missing']);
  const report = await env.mgr.entityLinks.repair();
  assert.equal(report.removed.length, 2);
  assert.equal(report.skipped.length, 1, 'le lien d’usage de la fiche méthode est conservé');
  assert.deepEqual((await env.mgr.documents.service.get(w.doc.id)).linkedEntities, []);
  assert.deepEqual(
    (await env.mgr.entityLinks.orphans()).map((o) => o.owner.type),
    ['methodology'],
  );
});

test('droits : un brouillon de fiche est introuvable pour un Utilisateur ; un projet inconnu est refusé', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  const draft = await env.mgr.cards.create(env.card({ title: 'Brouillon' }));
  await env.mgr.documents.links.link(w.doc.id, { type: 'risk', id: w.risk.id });
  const hidden = await env.usr.entityLinks.resolve('methodology', draft.id);
  assert.equal(hidden.missing, true, 'un brouillon est introuvable pour un Utilisateur');
  assert.ok((await env.mgr.entityLinks.resolve('methodology', draft.id)).label === 'Brouillon');
  await assert.rejects(env.usr.entityLinks.related('project', 'prj_inconnu'), (e) => e.code === 'E_NOT_FOUND');
});

test('météo : contexte du projet (risques, décisions, documents, communications) et raccourci vers la présentation PowerPoint', async () => {
  const env = await integrationEnv();
  const w = await env.world();
  const weather = env.w('manager', 'usr_MANAGER').weather;
  const evaluated = await weather.evaluate(env.project.id);
  const dimensions = evaluated.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' }));
  const created = await weather.create({
    projectId: env.project.id,
    period: { start: '2026-02-01', end: '2026-02-28', label: 'Février 2026' },
    dimensions,
    keyMessage: 'Message',
    decisionsRequested: [{ text: 'Décider' }],
    nextSteps: [{ text: 'Étape' }],
  });
  const r = await env.mgr.entityLinks.related('weather', created.id);
  assert.deepEqual(ids(r.groups.risks), [w.risk.id]);
  assert.deepEqual(ids(r.groups.decisions), [w.decision.id]);
  assert.deepEqual(ids(r.groups.documents), [w.doc.id]);
  assert.deepEqual(ids(r.groups.communications), [w.comm.id]);
  assert.ok([...r.groups.risks, ...r.groups.documents].every((x) => x.relation === 'via' && x.via === 'projet'));
  assert.deepEqual(
    r.shortcuts.map((x) => x.route.path),
    [`/meteo/${env.project.id}/presentation`],
  );
  const fromProject = await env.mgr.entityLinks.related('project', env.project.id);
  assert.ok(ids(fromProject.groups.weathers).includes(created.id), 'la météo est aussi visible depuis le projet');
});
