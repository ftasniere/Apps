import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, PROFILES, DEFAULT_ROLE, isRole, requiresAuth, profileLabel } from '../../../src/security/roles.js';

test('trois profils, Utilisateur par défaut', () => {
  assert.deepEqual(
    PROFILES.map((p) => p.id),
    ['user', 'manager', 'admin'],
  );
  assert.equal(DEFAULT_ROLE, 'user');
});

test('seuls Gestionnaire et Administrateur exigent une authentification', () => {
  assert.equal(requiresAuth('user'), false);
  assert.equal(requiresAuth('manager'), true);
  assert.equal(requiresAuth('admin'), true);
});

test('libellés français et validation des identifiants', () => {
  assert.equal(profileLabel('manager'), 'Gestionnaire');
  assert.equal(ROLES.admin.label, 'Administrateur');
  assert.equal(isRole('admin'), true);
  assert.equal(isRole('root'), false);
});
