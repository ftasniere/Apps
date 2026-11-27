import '../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNotifier } from '../../src/core/notifications.js';
import { AppError, toUserMessage, installGlobalErrorHandlers } from '../../src/core/errors.js';
import { toastHost } from '../../src/ui/components/toast-host.js';

test('notify ajoute, dismiss retire, les abonnés sont informés', () => {
  const n = createNotifier({ autoDismissMs: 0 });
  let last;
  n.subscribe((list) => (last = list));
  const id = n.notify({ level: 'success', message: 'Fait' });
  assert.equal(last.length, 1);
  assert.equal(last[0].level, 'success');
  n.dismiss(id);
  assert.equal(last.length, 0);
});

test('un niveau invalide est ramené à info', () => {
  const n = createNotifier({ autoDismissMs: 0 });
  n.notify({ level: 'bizarre', message: 'x' });
  assert.equal(n.list()[0].level, 'info');
});

test('toUserMessage : AppError vs erreur inconnue', () => {
  assert.equal(toUserMessage(new AppError('E_X', 'Message clair')), 'Message clair');
  assert.match(toUserMessage(new Error('stack interne')), /inattendue/);
  assert.doesNotMatch(toUserMessage(new Error('stack interne')), /interne/);
});

test('error : conserve le code et la cause', () => {
  const cause = new Error('c');
  const e = new AppError('E_Y', 'msg', { cause });
  assert.equal(e.code, 'E_Y');
  assert.equal(e.cause, cause);
});

test('les erreurs globales sont converties en notifications', () => {
  const n = createNotifier({ autoDismissMs: 0 });
  const target = new window.EventTarget();
  const off = installGlobalErrorHandlers(target, n, { log: () => {} });
  const ev = new window.Event('unhandledrejection');
  ev.reason = new AppError('E_Z', 'Rejet');
  target.dispatchEvent(ev);
  assert.equal(n.list()[0].message, 'Rejet');
  assert.equal(n.list()[0].level, 'error');
  off();
});

test('toastHost rend les notifications dans une région live', () => {
  const n = createNotifier({ autoDismissMs: 0 });
  const host = toastHost(n);
  assert.equal(host.getAttribute('aria-live'), 'polite');
  n.notify({ level: 'warning', message: 'Attention' });
  assert.match(host.textContent, /Attention/);
  host.querySelector('button').click();
  assert.equal(n.list().length, 0);
  assert.equal(host.querySelectorAll('.alert').length, 0);
});
