import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, DEFAULT_RULES, validateRules, recipientsFor, isVisibleTo } from '../../../src/modules/settings/notifications-service.js';

test('événements notifiables et règles par défaut valides', () => {
  assert.deepEqual(
    EVENTS.map((e) => e.code),
    [
      'approval.requested',
      'approval.decided',
      'project.transition',
      'template.applied',
      'alert.critical',
      'document.review.requested',
      'document.review.completed',
      'document.validation.requested',
      'document.validated',
      'document.published',
      'communication.validation.requested',
      'communication.validated',
      'communication.sent',
      'methodology.review.requested',
      'methodology.review.completed',
      'methodology.validation.requested',
      'methodology.validated',
      'methodology.published',
    ],
  );
  assert.deepEqual(validateRules(DEFAULT_RULES), {});
});

test('validation des règles : événement connu, destinataires, activation', () => {
  assert.ok(validateRules([{ id: 'r1', event: 'inconnu', roles: ['admin'], enabled: true }])['0.event']);
  assert.ok(validateRules([{ id: 'r1', event: 'project.transition', roles: ['root'], enabled: true }])['0.roles']);
  assert.ok(validateRules([{ id: 'r1', event: 'project.transition', roles: [], enabled: true }])['0.roles'], 'au moins un destinataire');
  assert.deepEqual(validateRules([{ id: 'r1', event: 'project.transition', roles: [], toRequester: true, enabled: true }]), {});
  assert.ok(validateRules([{ id: 'r1', event: 'project.transition', roles: ['admin'], enabled: 'oui' }])['0.enabled']);
  assert.ok(
    validateRules([
      { id: 'r1', event: 'project.transition', roles: ['admin'], enabled: true },
      { id: 'r1', event: 'alert.critical', roles: ['admin'], enabled: true },
    ])['1.id'],
  );
});

test('destinataires : rôles de la règle, demandeur, règles désactivées ignorées', () => {
  const rules = [
    { id: 'a', event: 'approval.decided', roles: [], toRequester: true, enabled: true },
    { id: 'b', event: 'approval.decided', roles: ['admin'], enabled: true },
    { id: 'c', event: 'approval.decided', roles: ['manager'], enabled: false },
  ];
  assert.deepEqual(recipientsFor(rules, 'approval.decided', { requesterId: 'usr_1' }), {
    roles: ['admin'],
    userIds: ['usr_1'],
    logins: [],
  });
  assert.deepEqual(recipientsFor(rules, 'project.transition', {}), { roles: [], userIds: [], logins: [] });
});

test('documents : destinataires désignés par l’action (comptes, identifiants de connexion, rôles de repli)', () => {
  const rules = [{ id: 'd', event: 'document.published', roles: [], toInvolved: true, enabled: true }];
  const recipients = recipientsFor(rules, 'document.published', {
    involvedUserIds: ['usr_1'],
    involvedLogins: ['alex'],
    involvedRoles: ['manager'],
  });
  assert.deepEqual(recipients, { roles: ['manager'], userIds: ['usr_1'], logins: ['alex'] });
  assert.deepEqual(recipientsFor([{ ...rules[0], enabled: false }], 'document.published', { involvedLogins: ['alex'] }), {
    roles: [],
    userIds: [],
    logins: [],
  });
  assert.deepEqual(validateRules(rules), {}, 'une règle « personnes concernées » est valide sans rôle');
});

test('visibilité d’une notification par identifiant de connexion', () => {
  const n = { recipients: { roles: [], userIds: [], logins: ['alex'] } };
  assert.equal(isVisibleTo(n, { role: 'manager', userId: 'usr_1', login: 'alex' }), true);
  assert.equal(isVisibleTo(n, { role: 'manager', userId: 'usr_1', login: 'sam' }), false);
});

test('visibilité d’une notification : par rôle ou par personne', () => {
  const n = { recipients: { roles: ['admin'], userIds: ['usr_9'] } };
  assert.equal(isVisibleTo(n, { role: 'admin', userId: 'usr_1' }), true);
  assert.equal(isVisibleTo(n, { role: 'manager', userId: 'usr_9' }), true);
  assert.equal(isVisibleTo(n, { role: 'manager', userId: 'usr_1' }), false);
  assert.equal(isVisibleTo(n, { role: 'user', userId: null }), false);
});
