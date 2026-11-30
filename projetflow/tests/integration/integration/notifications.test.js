/** Notifications unifiées : sources, catégories, filtres, lu, préférences, journalisation, droits. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integrationEnv } from '../../helpers/integration-env.js';
import { publishedCard } from '../../helpers/methodology-env.js';
import { sealEnvelope } from '../../../src/data/envelope.js';

const byCategory = (r, category) => r.items.filter((i) => i.category === category);

/** Un projet « chargé » : un exemplaire de chaque situation à notifier. */
async function busy() {
  const env = await integrationEnv();
  const mgr = env.mgr;
  const comm = env.comm('manager', 'usr_MANAGER');
  const soon = new Date(env.now() + 3 * 86_400_000).toISOString();
  const risk = await mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  const decision = await mgr.governance.decisions.create(env.project.id, { subject: 'Choix de l’hébergeur', dueDate: '2020-01-01' });
  const decisions = env.disk('decisions.json');
  decisions.decisions.find((d) => d.id === decision.id).createdAt = '2020-01-01T00:00:00.000Z';
  env.mockFs.setFile(env.root, 'decisions.json', JSON.stringify(await sealEnvelope(decisions, { now: Date.now(), updatedBy: 'usr_X' })));
  await env.engine.refresh();
  const doc = await mgr.documents.service.create(env.docInput({ title: 'Charte à valider', validatorId: env.sponsor.id }));
  await mgr.documents.reviews.requestReview(doc.id, { reviewerIds: [env.manager.id], validatorId: env.sponsor.id });
  await env.adm.documents.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.manager.id });
  const message = await comm.communications.create(env.commInput({ title: 'Annonce à valider', validatorId: env.sponsor.id }));
  await comm.communications.submit(message.id);
  const meeting = await comm.meetings.create(env.meetingInput({ title: 'Comité imminent', scheduledAt: soon }));
  const late = await comm.meetings.create(
    env.meetingInput({
      title: 'Réunion passée',
      scheduledAt: '2026-01-05T09:00:00Z',
      actions: [{ title: 'Relancer', ownerId: env.manager.id, dueDate: '2026-01-10' }],
    }),
  );
  const card = await publishedCard(env, { title: 'Fiche ancienne' });
  const cards = env.disk('methodology.json');
  cards.cards.find((c) => c.id === card.id).reviewDueAt = '2020-01-01';
  env.mockFs.setFile(env.root, 'methodology.json', JSON.stringify(await sealEnvelope(cards, { now: Date.now(), updatedBy: 'usr_X' })));
  await env.engine.refresh();
  return { env, risk, decision, doc, message, meeting, late, card };
}

test('toutes les catégories demandées sont alimentées, avec route d’ouverture directe', async () => {
  const { env, risk, doc, message, meeting, card } = await busy();
  const r = await env.mgr.notifications.list();
  for (const c of [
    'risk_critical',
    'decision_pending',
    'document_validation',
    'communication_validation',
    'meeting_prepare',
    'action_late',
    'methodology_review',
    'weather_update',
  ])
    assert.ok(byCategory(r, c).length >= 1, c);
  const riskItem = byCategory(r, 'risk_critical')[0];
  assert.equal(riskItem.severity, 'critical');
  assert.deepEqual(riskItem.entity, { type: 'risk', id: risk.id });
  assert.equal(riskItem.route.path, `/projets/${env.project.id}/gouvernance/risques`);
  assert.equal(byCategory(r, 'document_validation')[0].route.path, `/documents/${doc.id}`);
  assert.equal(byCategory(r, 'communication_validation')[0].route.path, `/communication/${message.id}`);
  assert.equal(byCategory(r, 'meeting_prepare')[0].route.path, `/communication/reunions/${meeting.id}`);
  assert.equal(byCategory(r, 'methodology_review')[0].route.path, `/methodes/${card.id}`);
  assert.equal(byCategory(r, 'weather_update')[0].route.path, `/meteo/${env.project.id}`);
  assert.equal(r.items[0].severity, 'critical', 'les plus sévères d’abord');
  assert.equal(r.counts.unread, r.items.length);
  assert.deepEqual(r.unavailable, []);
});

test('filtres, marquage comme lu (un élément puis tout), lu persistant, nouvel état = nouvelle notification', async () => {
  const { env, risk } = await busy();
  const all = await env.mgr.notifications.list();
  const onlyRisks = await env.mgr.notifications.list({ categories: ['risk_critical', 'decision_pending'] });
  assert.ok(onlyRisks.items.length >= 2 && onlyRisks.items.every((i) => ['risk_critical', 'decision_pending'].includes(i.category)));
  const first = onlyRisks.items[0];
  await env.mgr.notifications.markRead([first.id]);
  assert.equal((await env.mgr.notifications.list()).counts.unread, all.counts.unread - 1);
  assert.equal(
    (await env.mgr.notifications.list({ unreadOnly: true })).items.some((i) => i.id === first.id),
    false,
  );
  // Changement d’état : la criticité d’un risque change ⇒ nouvelle empreinte ⇒ de nouveau non lu.
  await env.mgr.governance.risks.update(env.project.id, risk.id, { probability: 4, impact: 5 });
  const after = await env.mgr.notifications.list();
  assert.ok(after.items.some((i) => i.category === 'risk_critical' && !i.read));
  await env.mgr.notifications.markAllRead();
  const done = await env.mgr.notifications.list();
  assert.equal(done.counts.unread, 0);
  assert.deepEqual(await env.mgr.notifications.unreadCount(), { unread: 0, critical: 0 });
});

test('préférences : une catégorie masquée disparaît des listes et des compteurs ; réglage propre à chaque personne', async () => {
  const { env } = await busy();
  const before = await env.mgr.notifications.list();
  await env.mgr.notifications.setMuted(['risk_critical', 'inconnue']);
  const prefs = await env.mgr.notifications.preferences();
  assert.equal(prefs.find((p) => p.code === 'risk_critical').enabled, false);
  assert.equal(
    prefs.find((p) => p.code === 'inconnue'),
    undefined,
  );
  const after = await env.mgr.notifications.list();
  assert.equal(
    after.items.some((i) => i.category === 'risk_critical'),
    false,
  );
  assert.equal(after.counts.unread, before.counts.unread - before.items.filter((i) => i.category === 'risk_critical').length);
  assert.ok((await env.mgr.notifications.list({ includeMuted: true })).items.some((i) => i.category === 'risk_critical'));
  const adminPrefs = await env.adm.notifications.preferences();
  assert.ok(
    adminPrefs.every((p) => p.enabled),
    'le réglage d’une personne ne change pas celui des autres',
  );
});

test('journalisation : une notification critique est journalisée une seule fois par empreinte, jamais si masquée', async () => {
  const { env } = await busy();
  const logged = () => env.localActions().filter((a) => a === 'notification.important').length;
  const first = await env.mgr.notifications.list();
  const criticals = first.items.filter((i) => i.severity === 'critical').length;
  assert.ok(criticals >= 1);
  assert.equal(logged(), criticals);
  await env.mgr.notifications.list();
  assert.equal(logged(), criticals, 'pas de doublon à la réouverture');
  // Une personne qui a masqué la catégorie ne déclenche aucune journalisation pour elle.
  await env.adm.notifications.setMuted(['risk_critical']);
  const before = logged();
  await env.adm.notifications.list();
  const adminCriticals = (await env.adm.notifications.list()).items.filter((i) => i.severity === 'critical').length;
  assert.equal(logged(), before + adminCriticals);
  assert.ok(!env.sharedAudit().some((e) => e.action === 'notification.important'), 'journal local au poste');
});

test('droits : un Utilisateur ne reçoit pas les validations, ni les revues de fiches ; les alertes de projet restent visibles', async () => {
  const { env } = await busy();
  const r = await env.usr.notifications.list();
  for (const c of ['document_validation', 'communication_validation', 'methodology_review', 'weather_update'])
    assert.equal(byCategory(r, c).length, 0, c);
  assert.ok(byCategory(r, 'risk_critical').length >= 1);
});

test('événements internes : les demandes de revue arrivent au centre ; marqués lus aussi dans leur fichier', async () => {
  const { env } = await busy();
  const r = await env.adm.notifications.list();
  const events = byCategory(r, 'event');
  assert.ok(events.length >= 1, 'une demande de revue de document génère un événement interne');
  assert.ok(events.every((e) => e.id.startsWith('event:') && e.source === 'event'));
  await env.adm.notifications.markRead([events[0].id]);
  const again = await env.adm.notifications.list();
  assert.equal(again.items.find((i) => i.id === events[0].id).read, true);
});
