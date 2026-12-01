import '../../helpers/setup-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchFocus } from '../../../src/ui/components/focus-highlight.js';

const outlet = () => {
  const el = document.createElement('main');
  document.body.append(el);
  return el;
};
const add = (parent, html) => parent.insertAdjacentHTML('beforeend', html);

test('élément déjà présent : entouré, focalisé, repère retiré au changement de page', () => {
  const main = outlet();
  add(main, '<article data-entity="risk:rsk_1">A</article><article data-entity="risk:rsk_2">B</article>');
  watchFocus(main, 'risk:rsk_2');
  assert.equal(main.querySelector('.is-focused').dataset.entity, 'risk:rsk_2');
  assert.equal(document.activeElement.dataset.entity, 'risk:rsk_2');
  watchFocus(main, null);
  assert.equal(main.querySelector('.is-focused'), null);
});

test('page asynchrone : l’élément apparaît plus tard et est repéré ; sélecteurs historiques (data-risk, data-task-id)', async () => {
  const main = outlet();
  const stop = watchFocus(main, 'task:tsk_9', { timeout: 500 });
  add(main, '<div data-task-id="tsk_9">Tâche</div>');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(main.querySelector('[data-task-id="tsk_9"]').classList.contains('is-focused'));
  stop();
  const other = outlet();
  watchFocus(other, 'risk:rsk_7');
  add(other, '<article data-risk="rsk_7">R</article>');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(other.querySelector('[data-risk="rsk_7"]').classList.contains('is-focused'));
});

test('identifiant absent ou valeur malveillante : aucun effet, aucune boucle, pas d’injection de sélecteur', async () => {
  const main = outlet();
  add(main, '<p data-entity="risk:a">x</p>');
  watchFocus(main, 'risk:a"] , body [x="');
  watchFocus(main, 'nimportequoi');
  watchFocus(main, 'risk:inconnu', { timeout: 30 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(main.querySelector('.is-focused'), null);
});
