import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newId } from '../../src/core/ids.js';

test('newId : préfixe + ULID de 26 caractères Crockford', () => {
  assert.match(newId('usr'), /^usr_[0-9A-HJKMNP-TV-Z]{26}$/);
});

test('newId : 10 000 identifiants uniques', () => {
  const ids = new Set(Array.from({ length: 10_000 }, () => newId('aud')));
  assert.equal(ids.size, 10_000);
});

test('newId : triable par date de création', () => {
  const a = newId('x', { now: 1_700_000_000_000 });
  const b = newId('x', { now: 1_700_000_001_000 });
  assert.ok(a < b);
});
