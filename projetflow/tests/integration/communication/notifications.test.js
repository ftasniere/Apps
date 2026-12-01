import { test } from 'node:test';
import assert from 'node:assert/strict';
import { communicationEnv } from '../../helpers/communication-env.js';

async function world(env) {
  await env.mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  await env.mgr.meetings.create({
    projectId: env.project.id,
    type: 'team_point',
    title: 'Point',
    scheduledAt: '2020-01-01T09:00:00Z',
    organizerId: env.manager.id,
    agenda: [{ title: 'Tour de table' }],
    actions: [{ title: 'Action oubliée', ownerId: env.manager.id, dueDate: '2020-02-01' }],
  });
  const doc = await env.mgr.documents.service.create({
    projectId: env.project.id,
    title: 'Charte',
    type: 'charter',
    validatorId: env.sponsor.id,
  });
  await env.mgr.documents.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] });
  await env.adm.documents.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.sponsor.id });
  return doc;
}

test('règles : six déclencheurs, valeurs par défaut, modification réservée à l’Administrateur, webhook refusé', async () => {
  const env = await communicationEnv();
  const configs = await env.mgr.notificationCenter.configs();
  assert.deepEqual(
    configs.map((c) => c.trigger),
    ['risk.critical', 'task.late', 'budget.overrun', 'decision.pending', 'document.to_validate', 'action.late'],
  );
  assert.ok(configs.every((c) => c.enabled && c.channels.join() === 'in_app'));
  await assert.rejects(env.mgr.notificationCenter.saveConfig('risk.critical', { enabled: false }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.adm.notificationCenter.saveConfig('inconnu', {}), env.rejects('E_NOT_FOUND'));
  for (const bad of [
    { channels: ['webhook'] },
    { channels: ['sms'] },
    { channels: [] },
    { frequency: 'chaque seconde' },
    { recipientRoles: ['root'] },
    { recipientRoles: [], recipientIds: [] },
    { recipientIds: ['res_fantome'] },
    { enabled: 'oui' },
  ])
    await assert.rejects(env.adm.notificationCenter.saveConfig('risk.critical', bad), env.rejects('E_VALIDATION'), JSON.stringify(bad));
  const saved = await env.adm.notificationCenter.saveConfig('risk.critical', {
    channels: ['in_app', 'email'],
    frequency: 'weekly',
    recipientIds: [env.sponsor.id],
  });
  assert.deepEqual([saved.channels, saved.frequency], [['in_app', 'email'], 'weekly']);
  assert.ok(env.sharedAudit().some((e) => e.action === 'commnotif.rule'));
  assert.equal(JSON.stringify(env.disk('comm-notifications.json')).includes('http'), false, 'aucune adresse ni secret stocké');
});

test('évaluation : risque critique, action en retard et document à valider déclenchent des notifications dédupliquées', async () => {
  const env = await communicationEnv();
  await world(env);
  await assert.rejects(env.usr.notificationCenter.evaluate(), env.rejects('E_FORBIDDEN'));
  const first = await env.mgr.notificationCenter.evaluate();
  assert.ok(first.created >= 3, `créées : ${first.created}`);
  const triggers = new Set((await env.mgr.notificationCenter.list()).map((n) => n.trigger));
  for (const t of ['risk.critical', 'action.late', 'document.to_validate']) assert.ok(triggers.has(t), t);
  assert.deepEqual(await env.mgr.notificationCenter.evaluate(), { created: 0, skipped: 0 }, 'second passage : rien de nouveau');
  assert.ok(env.sharedAudit().some((e) => e.action === 'commnotif.fire'));
});

test('désactiver un déclencheur : plus aucune notification de ce type ; changer la fenêtre de fréquence en recrée une', async () => {
  const env = await communicationEnv();
  await world(env);
  await env.adm.notificationCenter.saveConfig('risk.critical', { enabled: false });
  await env.mgr.notificationCenter.evaluate();
  assert.equal(
    (await env.mgr.notificationCenter.list()).some((n) => n.trigger === 'risk.critical'),
    false,
  );
  await env.adm.notificationCenter.saveConfig('risk.critical', { enabled: true, frequency: 'daily' });
  await env.mgr.notificationCenter.evaluate();
  const count = (await env.mgr.notificationCenter.list()).filter((n) => n.trigger === 'risk.critical').length;
  assert.equal(count, 1);
  env.clock.t += 2 * 86_400_000; // deux jours plus tard : nouvelle fenêtre quotidienne
  await env.mgr.notificationCenter.evaluate();
  assert.equal((await env.mgr.notificationCenter.list()).filter((n) => n.trigger === 'risk.critical').length, 2);
  await env.adm.notificationCenter.saveConfig('risk.critical', { frequency: 'immediate' });
  env.clock.t += 5 * 86_400_000;
  await env.mgr.notificationCenter.evaluate();
  await env.mgr.notificationCenter.evaluate();
  assert.equal(
    (await env.mgr.notificationCenter.list()).filter((n) => n.trigger === 'risk.critical').length,
    3,
    'immédiate : une seule fois par événement',
  );
});

test('destinataires : un Utilisateur ne voit que ce qui est adressé à son rôle ou à sa personne ; écarter ; historique complet pour les gestionnaires', async () => {
  const env = await communicationEnv();
  await world(env);
  await env.mgr.notificationCenter.evaluate();
  assert.equal((await env.usr.notificationCenter.list()).length, 0, 'règles par défaut : Gestionnaires et Administrateurs seulement');
  await env.adm.notificationCenter.saveConfig('risk.critical', { recipientRoles: ['user'] });
  env.clock.t += 2 * 86_400_000;
  await env.mgr.notificationCenter.evaluate();
  assert.deepEqual(
    (await env.usr.notificationCenter.list()).map((n) => n.trigger),
    ['risk.critical'],
  );
  assert.equal((await env.usr.notificationCenter.list({ scope: 'all' })).length, 1, 'scope « all » ignoré pour un Utilisateur');
  assert.ok((await env.mgr.notificationCenter.list({ scope: 'all' })).length > 1);
  const mine = (await env.mgr.notificationCenter.list())[0];
  await assert.rejects(env.usr.notificationCenter.dismiss(mine.id), env.rejects('E_FORBIDDEN'));
  assert.equal((await env.mgr.notificationCenter.dismiss(mine.id)).status, 'dismissed');
  assert.equal((await env.mgr.notificationCenter.list({ status: 'dismissed' })).length, 1);
});

test('e-mail : notification « à envoyer », envoi seulement après confirmation explicite, préparé et simulé', async () => {
  const env = await communicationEnv();
  await world(env);
  await env.adm.notificationCenter.saveConfig('risk.critical', { channels: ['email'] });
  await env.mgr.notificationCenter.evaluate();
  const pending = (await env.mgr.notificationCenter.list({ status: 'to_send' }))[0];
  assert.equal(pending.channel, 'email');
  assert.equal(pending.sentAt, null);
  await assert.rejects(env.mgr.notificationCenter.confirmSend(pending.id), env.rejects('E_VALIDATION'), 'sans confirmation');
  await assert.rejects(env.usr.notificationCenter.confirmSend(pending.id, { confirm: true }), env.rejects('E_FORBIDDEN'));
  const { notification, delivery } = await env.mgr.notificationCenter.confirmSend(pending.id, { confirm: true });
  assert.equal(notification.status, 'sent');
  assert.ok(notification.sentAt);
  assert.ok(delivery.mailto.startsWith('mailto:?subject='));
  await assert.rejects(env.mgr.notificationCenter.confirmSend(pending.id, { confirm: true }), env.rejects('E_VALIDATION'), 'déjà envoyée');
});
