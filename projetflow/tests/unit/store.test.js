import '../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../src/core/store.js';
import { bind } from '../../src/core/dom.js';

test('getState retourne une copie figée de l’état initial', () => {
  const store = createStore({ a: 1 });
  assert.deepEqual(store.getState(), { a: 1 });
  assert.throws(() => {
    'use strict';
    store.getState().a = 2;
  });
});

test('setState fusionne un objet et notifie les abonnés', () => {
  const store = createStore({ a: 1, b: 1 });
  const seen = [];
  store.subscribe((state, prev) => seen.push([prev.a, state.a]));
  store.setState({ a: 2 });
  assert.deepEqual(store.getState(), { a: 2, b: 1 });
  assert.deepEqual(seen, [[1, 2]]);
});

test('setState accepte une fonction et ignore les changements nuls', () => {
  const store = createStore({ n: 1 });
  let calls = 0;
  store.subscribe(() => calls++);
  store.setState((s) => ({ n: s.n + 1 }));
  store.setState({ n: 2 });
  assert.equal(store.getState().n, 2);
  assert.equal(calls, 1);
});

test('unsubscribe arrête les notifications', () => {
  const store = createStore({ a: 1 });
  let calls = 0;
  const off = store.subscribe(() => calls++);
  off();
  store.setState({ a: 2 });
  assert.equal(calls, 0);
});

test('bind met à jour l’interface quand l’état change', () => {
  const store = createStore({ count: 0 });
  const host = document.createElement('div');
  const stop = bind(
    host,
    store,
    (s) => s.count,
    (count) => {
      const p = document.createElement('p');
      p.textContent = `n=${count}`;
      return p;
    },
  );
  assert.equal(host.textContent, 'n=0');
  store.setState({ count: 3 });
  assert.equal(host.textContent, 'n=3');
  stop();
  store.setState({ count: 4 });
  assert.equal(host.textContent, 'n=3');
});

test('bind ne re-rend pas si la valeur sélectionnée est inchangée', () => {
  const store = createStore({ a: 1, b: 1 });
  const host = document.createElement('div');
  let renders = 0;
  bind(
    host,
    store,
    (s) => s.a,
    () => {
      renders++;
      return document.createElement('span');
    },
  );
  store.setState({ b: 2 });
  assert.equal(renders, 1);
});
