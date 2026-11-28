import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentsEnv } from '../../helpers/documents-env.js';
import { fingerprintOf } from '../../../src/modules/documents/document-model.js';

const draft = (env, extra = {}) => env.mgr.service.create(env.input({ validatorId: env.sponsor.id, ...extra }));

test('demande de revue : au moins un relecteur, statut « en revue », notification, journal', async () => {
  const env = await documentsEnv();
  const doc = await draft(env);
  await assert.rejects(env.mgr.reviews.requestReview(doc.id, { reviewerIds: [] }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.reviews.requestReview(doc.id, { reviewerIds: ['res_inconnu'] }), env.rejects('E_VALIDATION'));
  const asked = await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id, env.manager.id], message: 'Merci de relire' });
  assert.equal(asked.status, 'in_review');
  assert.deepEqual(
    asked.reviews.map((r) => [r.reviewerId, r.status, r.version]),
    [
      [env.sponsor.id, 'pending', '1.0'],
      [env.manager.id, 'pending', '1.0'],
    ],
  );
  await assert.rejects(env.mgr.service.update(doc.id, { title: 'Pendant la revue' }), env.rejects('E_VALIDATION'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.review.request'));
});

test('réponses : toutes acceptées ⇒ « à valider » ; un refus ou « à compléter » ⇒ retour au brouillon avec commentaire', async () => {
  const env = await documentsEnv();
  const doc = await draft(env);
  await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id, env.manager.id] });
  const half = await env.adm.reviews.respond(doc.id, { decision: 'accepted', comment: 'Bon pour moi', reviewerId: env.sponsor.id });
  assert.equal(half.status, 'in_review', 'une réponse sur deux : toujours en revue');
  const done = await env.adm.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.manager.id });
  assert.deepEqual([done.status, Boolean(done.reviewedAt)], ['to_validate', true]);

  const second = await draft(env, { title: 'Autre document' });
  await env.mgr.reviews.requestReview(second.id, { reviewerIds: [env.sponsor.id] });
  await assert.rejects(
    env.adm.reviews.respond(second.id, { decision: 'refused', reviewerId: env.sponsor.id }),
    env.rejects('E_VALIDATION'),
    'motif obligatoire pour un refus',
  );
  const refused = await env.adm.reviews.respond(second.id, { decision: 'refused', comment: 'Hors périmètre', reviewerId: env.sponsor.id });
  assert.deepEqual([refused.status, refused.reviews.at(-1).status, refused.reviews.at(-1).comment], ['draft', 'refused', 'Hors périmètre']);

  const third = await draft(env, { title: 'Troisième' });
  await env.mgr.reviews.requestReview(third.id, { reviewerIds: [env.sponsor.id] });
  const needs = await env.adm.reviews.respond(third.id, {
    decision: 'needs_changes',
    comment: 'Ajouter les risques',
    reviewerId: env.sponsor.id,
  });
  assert.deepEqual([needs.status, needs.reviews.at(-1).status], ['draft', 'needs_changes']);
  assert.ok(env.sharedAudit().filter((e) => e.action === 'document.review.respond').length >= 4);
});

test('personne ↔ compte : seul le compte associé (ou un Administrateur) répond pour un relecteur ; notifications ciblées ; « mes revues »', async () => {
  const env = await documentsEnv();
  await assert.rejects(
    env.mgr.projects.service.linkResourceAccount(env.sponsor.id, 'sponsor.test'),
    env.rejects('E_FORBIDDEN'),
    'réservé à l’Administrateur',
  );
  await assert.rejects(env.adm.projects.service.linkResourceAccount(env.sponsor.id, 'x'), env.rejects('E_VALIDATION'));
  await env.adm.projects.service.linkResourceAccount(env.sponsor.id, 'sponsor.test');
  await assert.rejects(
    env.adm.projects.service.linkResourceAccount(env.manager.id, 'sponsor.test'),
    env.rejects('E_VALIDATION'),
    'un compte, une personne',
  );
  assert.equal(env.disk('resources.json').resources.find((r) => r.id === env.sponsor.id).accountLogin, 'sponsor.test');
  assert.ok(env.sharedAudit().some((e) => e.action === 'resource.link-account'));

  const doc = await draft(env);
  await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] });
  const note = env.disk('settings.json').notifications.find((n) => n.event === 'document.review.requested');
  assert.deepEqual(note.recipients.logins, ['sponsor.test'], 'notification adressée au compte du relecteur');
  assert.deepEqual(note.recipients.roles, [], 'pas de repli sur les rôles quand la personne a un compte');
  // Le Gestionnaire (login « manager ») n'est pas le compte du relecteur : refusé ; l'Administrateur peut agir pour lui.
  await assert.rejects(env.mgr.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.sponsor.id }), env.rejects('E_FORBIDDEN'));
  assert.equal((await env.adm.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.sponsor.id })).status, 'to_validate');
  // La liste « mes revues » suit le compte associé.
  const other = await draft(env, { title: 'Autre' });
  await env.mgr.reviews.requestReview(other.id, { reviewerIds: [env.manager.id] });
  assert.deepEqual(await env.mgr.reviews.pendingForMe(), [], 'le compte « manager » n’est associé à aucune personne');
  await env.adm.projects.service.linkResourceAccount(env.manager.id, 'manager');
  assert.deepEqual(
    (await env.mgr.reviews.pendingForMe()).map((d) => d.id),
    [other.id],
  );
  assert.ok((await env.mgr.reviews.pendingForMe()).length === 1);
  assert.equal(
    (await env.mgr.reviews.respond(other.id, { decision: 'accepted' })).status,
    'to_validate',
    'sans reviewerId : la revue du compte connecté',
  );
});

test('sans compte associé, les notifications de revue se replient sur les rôles Gestionnaire et Administrateur', async () => {
  const env = await documentsEnv();
  const doc = await draft(env);
  await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] });
  const note = env.disk('settings.json').notifications.find((n) => n.event === 'document.review.requested');
  assert.deepEqual([note.recipients.roles, note.recipients.logins], [['manager', 'admin'], []]);
  const visible = await env.mgr.projects.notifications.listForCurrentUser();
  assert.ok(visible.some((n) => n.event === 'document.review.requested'));
  assert.equal((await env.usr.projects.notifications.listForCurrentUser()).length, 0, 'un Utilisateur ne reçoit rien');
});

test('validation : décision et signature simple (validateur, date, commentaire, empreinte) ; refus ⇒ brouillon', async () => {
  const env = await documentsEnv();
  const doc = await draft(env, { checksum: `sha256:${'a'.repeat(64)}` });
  await assert.rejects(
    env.mgr.reviews.validate(doc.id, { decision: 'approved' }),
    env.rejects('E_VALIDATION'),
    'pas avant la fin de la revue',
  );
  await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] });
  await env.adm.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.sponsor.id });
  await assert.rejects(env.usr.reviews.validate(doc.id, { decision: 'approved' }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(
    env.mgr.reviews.validate(doc.id, { decision: 'rejected' }),
    env.rejects('E_VALIDATION'),
    'commentaire obligatoire pour un refus',
  );
  const validated = await env.mgr.reviews.validate(doc.id, { decision: 'approved', comment: 'Conforme' });
  assert.equal(validated.status, 'validated');
  assert.deepEqual(
    [validated.validation.validatorId, validated.validation.comment, validated.validation.version],
    [env.sponsor.id, 'Conforme', '1.0'],
  );
  assert.equal(validated.validation.fingerprint, await fingerprintOf({ ...validated, status: 'validated' }));
  assert.ok(validated.validatedAt);

  const other = await draft(env, { title: 'À refuser' });
  await env.mgr.reviews.requestReview(other.id, { reviewerIds: [env.sponsor.id] });
  await env.adm.reviews.respond(other.id, { decision: 'accepted', reviewerId: env.sponsor.id });
  const back = await env.mgr.reviews.validate(other.id, { decision: 'needs_changes', comment: 'Compléter l’annexe' });
  assert.deepEqual([back.status, back.validation], ['draft', null]);
});

test('publication : seulement après validation, sauf dérogation paramétrable ; notification et journal', async () => {
  const env = await documentsEnv();
  const doc = await draft(env);
  await assert.rejects(env.mgr.reviews.publish(doc.id, {}), env.rejects('E_VALIDATION'));
  await env.adm.service.saveSettings({ allowPublishWithoutValidation: true });
  await assert.rejects(env.mgr.reviews.publish(doc.id, {}), env.rejects('E_VALIDATION'), 'la dérogation exige un motif');
  const waived = await env.mgr.reviews.publish(doc.id, { waiverReason: 'Document urgent' });
  assert.deepEqual([waived.status, Boolean(waived.publishedAt)], ['published', true]);
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.publish' && /urgent/i.test(e.reason ?? '')));
  await assert.rejects(env.usr.reviews.publish(doc.id, {}), env.rejects('E_FORBIDDEN'));
});

test('expiration, obsolescence, archivage et suppression logique (historique conservé)', async () => {
  const env = await documentsEnv();
  const doc = await draft(env, { expiresAt: '2026-01-01' });
  await env.adm.service.saveSettings({ allowPublishWithoutValidation: true });
  await env.mgr.reviews.publish(doc.id, { waiverReason: 'Test' });
  const shown = await env.usr.service.get(doc.id);
  assert.equal(shown.status, 'published', 'statut stocké inchangé');
  assert.equal(shown.displayStatus, 'obsolete', 'signalé obsolète à la lecture : la date d’expiration est passée');
  const archived = await env.mgr.service.archive(doc.id, 'Fin de vie');
  assert.equal(archived.status, 'archived');
  assert.equal((await env.usr.service.list({})).total, 0, 'archivé : masqué par défaut');
  assert.equal((await env.usr.service.list({ filters: { includeArchived: true } })).total, 1);
  await env.mgr.service.unarchive(doc.id);
  await assert.rejects(env.mgr.service.remove(doc.id, 'x'), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.adm.service.remove(doc.id, ' '), env.rejects('E_VALIDATION'));
  await env.adm.service.remove(doc.id, 'Créé par erreur');
  assert.equal((await env.usr.service.list({})).total, 0);
  await assert.rejects(env.usr.service.get(doc.id), env.rejects('E_NOT_FOUND'));
  const stored = env.disk('documents.json').documents[0];
  assert.deepEqual(
    [stored.status, stored.deletionReason, Boolean(stored.deletedAt), stored.audit.length > 0],
    ['deleted', 'Créé par erreur', true, true],
  );
  assert.equal((await env.adm.service.get(doc.id)).id, doc.id, 'l’Administrateur retrouve un document supprimé');
  const actions = env.sharedAudit().map((e) => e.action);
  for (const a of ['document.publish', 'document.archive', 'document.unarchive', 'document.delete']) assert.ok(actions.includes(a), a);
});

test('actions groupées : changement de statut, archivage, attribution de responsable, avec compte rendu des échecs', async () => {
  const env = await documentsEnv();
  const a = await draft(env, { title: 'A' });
  const b = await draft(env, { title: 'B' });
  const assigned = await env.mgr.service.assignOwner([a.id, b.id], env.sponsor.id);
  assert.deepEqual([assigned.done.length, assigned.failed.length], [2, 0]);
  assert.equal((await env.usr.service.get(a.id)).ownerId, env.sponsor.id);
  const mixed = await env.mgr.service.bulkSetStatus([a.id, b.id, 'doc_absent'], 'archived', { reason: 'Nettoyage' });
  assert.deepEqual([mixed.done.length, mixed.failed.length], [2, 1]);
  assert.equal(mixed.failed[0].id, 'doc_absent');
  const refused = await env.mgr.service.bulkSetStatus([a.id], 'published', { reason: 'x' });
  assert.deepEqual([refused.done.length, refused.failed.length], [0, 1], 'transition non autorisée par lot');
});

test('rediffusion : réservée aux documents publiés, destinataires connus, historique et journal conservés', async () => {
  const env = await documentsEnv();
  const doc = await draft(env);
  await assert.rejects(
    env.mgr.reviews.distribute(doc.id, { recipientIds: [env.sponsor.id] }),
    env.rejects('E_VALIDATION'),
    'brouillon : refus',
  );
  await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id] });
  await env.adm.reviews.respond(doc.id, { decision: 'accepted', reviewerId: env.sponsor.id });
  await env.adm.reviews.validate(doc.id, { decision: 'approved', comment: 'OK' });
  await env.mgr.reviews.publish(doc.id);
  await assert.rejects(env.mgr.reviews.distribute(doc.id, { recipientIds: [] }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.reviews.distribute(doc.id, { recipientIds: ['res_inconnu'] }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.usr.reviews.distribute(doc.id, { recipientIds: [env.sponsor.id] }), env.rejects('E_FORBIDDEN'));
  const sent = await env.mgr.reviews.distribute(doc.id, { recipientIds: [env.sponsor.id, env.sponsor.id], note: 'Mise à jour' });
  assert.deepEqual(sent.distribution.listIds, [env.sponsor.id]);
  const last = sent.distribution.history.at(-1);
  assert.deepEqual([last.recipients, last.note], [[env.sponsor.id], 'Mise à jour']);
  assert.equal(sent.distribution.history.length, 2, 'la publication reste dans l’historique');
  assert.equal(sent.status, 'published');
  assert.ok(env.sharedAudit().some((e) => e.action === 'document.distribute'));
});
