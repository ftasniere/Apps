import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, assertCan, PERMISSIONS } from '../../../src/security/permissions.js';
import { AppError } from '../../../src/core/errors.js';

// Matrice de référence (spécification) : [permission, utilisateur, gestionnaire, administrateur]
const MATRIX = [
  ['projects.read', true, true, true],
  ['projects.create', false, true, true],
  ['projects.update', false, true, true],
  ['risks.manage', false, true, true],
  ['resources.manage', false, true, true],
  ['users.manage', false, false, true],
  ['onedrive.select-folder', false, false, true],
  ['settings.global.update', false, false, true],
  ['audit.read', false, true, true],
  ['account.change-own-password', false, true, true],
  ['projects.archive', false, true, true],
  ['projects.delete', false, false, true],
  ['projects.export', true, true, true],
  ['tasks.manage', false, true, true],
  ['decisions.manage', false, true, true],
  ['decisions.decide', false, true, true],
  ['alerts.acknowledge', false, true, true],
  ['settings.limited', false, true, true],
  ['portfolio.manage', false, true, true],
  // Documentation projet
  ['documents.read', true, true, true],
  ['documents.create', false, true, true],
  ['documents.update', false, true, true],
  ['documents.comment', false, true, true],
  ['documents.review', false, true, true],
  ['documents.validate', false, true, true],
  ['documents.publish', false, true, true],
  ['documents.delete', false, false, true],
  ['documents.templates', false, true, true],
  ['documents.confidentiality', false, true, true],
  ['communication.read', true, true, true],
  ['communication.create', false, true, true],
  ['communication.update', false, true, true],
  ['communication.validate', false, true, true],
  ['communication.send', false, true, true],
  ['communication.stakeholders', false, true, true],
  ['communication.meetings', false, true, true],
  ['communication.templates', false, true, true],
  ['communication.notifications', false, false, true],
  ['communication.settings', false, false, true],
  ['weather.read', true, true, true],
  ['weather.create', false, true, true],
  ['weather.update', false, true, true],
  ['weather.validate', false, true, true],
  ['weather.generate', false, true, true],
  ['weather.templates', false, true, true],
  ['weather.templates.delete', false, false, true],
  ['weather.settings', false, false, true],
  ['methodology.read', true, true, true],
  ['methodology.create', false, true, true],
  ['methodology.update', false, true, true],
  ['methodology.review', false, true, true],
  ['methodology.validate', false, true, true],
  ['methodology.publish', false, true, true],
  ['methodology.use', false, true, true],
  ['methodology.export', false, true, true],
  ['methodology.delete', false, false, true],
  ['methodology.taxonomy', false, false, true],
  ['methodology.rules', false, false, true],
  ['methodology.settings', false, false, true],
  ['methodology.import', false, false, true],
];

test('la matrice correspond exactement à la spécification', () => {
  for (const [permission, user, manager, admin] of MATRIX) {
    assert.equal(can('user', permission), user, `user/${permission}`);
    assert.equal(can('manager', permission), manager, `manager/${permission}`);
    assert.equal(can('admin', permission), admin, `admin/${permission}`);
  }
  assert.deepEqual(Object.keys(PERMISSIONS).sort(), MATRIX.map((r) => r[0]).sort());
});

test('chaque permission est définie explicitement pour chaque rôle', () => {
  for (const [permission, byRole] of Object.entries(PERMISSIONS)) {
    for (const role of ['user', 'manager', 'admin']) assert.equal(typeof byRole[role], 'boolean', `${permission}/${role}`);
  }
});

test('refus par défaut : rôle ou permission inconnus', () => {
  assert.equal(can('root', 'projects.read'), false);
  assert.equal(can('admin', 'inconnue.action'), false);
  assert.equal(can(undefined, 'projects.read'), false);
});

test('la matrice est figée (non modifiable à l’exécution)', () => {
  assert.throws(() => {
    PERMISSIONS['users.manage'].user = true;
  });
});

test('assertCan lève E_FORBIDDEN pour une action non autorisée', () => {
  assert.doesNotThrow(() => assertCan('manager', 'projects.create'));
  assert.throws(
    () => assertCan('manager', 'users.manage'),
    (e) => e instanceof AppError && e.code === 'E_FORBIDDEN' && /non autorisée/.test(e.userMessage),
  );
});

test('visibilité par projet : « managers » est masqué au profil Utilisateur', () => {
  assert.equal(can('user', 'projects.read', { visibility: 'managers' }), false);
  assert.equal(can('user', 'projects.read', { visibility: 'all' }), true);
  assert.equal(can('user', 'projects.export', { visibility: 'managers' }), false);
  assert.equal(can('manager', 'projects.read', { visibility: 'managers' }), true);
  assert.equal(can('admin', 'projects.read', { visibility: 'managers' }), true);
  assert.equal(can('user', 'audit.read', { visibility: 'managers' }), false, 'la visibilité ne donne aucun droit');
  assert.throws(
    () => assertCan('user', 'projects.read', { visibility: 'managers' }),
    (e) => e.code === 'E_FORBIDDEN',
  );
});
