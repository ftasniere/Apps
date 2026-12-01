import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertShape } from '../../../src/data/envelope.js';

const bad = (domain, envelope) =>
  assert.throws(
    () => assertShape(domain, envelope),
    (e) => e.code === 'E_DATA_CORRUPT' && e.details?.file === `${domain}.json`,
  );

test('structure valide : collections absentes tolérées, tableaux d’objets acceptés', () => {
  assert.doesNotThrow(() => assertShape('projects', { schemaVersion: 1, revision: 1 }));
  assert.doesNotThrow(() => assertShape('projects', { schemaVersion: 1, revision: 1, projects: [] }));
  assert.doesNotThrow(() =>
    assertShape('projects', { schemaVersion: 1, revision: 1, projects: [{ id: 'a' }, { id: 'b', budget: 'libre' }] }),
  );
});

test('collection qui n’est pas un tableau : fichier invalide, nom du fichier indiqué', () => {
  bad('projects', { schemaVersion: 1, projects: 'oups' });
  bad('projects', { schemaVersion: 1, projects: { a: 1 } });
  bad('projects', { schemaVersion: 1, projects: null });
  bad('tasks', { schemaVersion: 1, tasks: [], milestones: 3 });
});

test('élément qui n’est pas un objet : fichier invalide', () => {
  bad('projects', { schemaVersion: 1, projects: [null] });
  bad('projects', { schemaVersion: 1, projects: [{ id: 'a' }, 'texte'] });
  bad('risks', { schemaVersion: 1, risks: [[]] });
  bad('risks', { schemaVersion: 1, risks: [42] });
});

test('le message est explicite et n’expose aucun détail technique', () => {
  try {
    assertShape('projects', { schemaVersion: 1, projects: 'oups' });
    assert.fail('une erreur était attendue');
  } catch (e) {
    assert.match(e.userMessage, /projects\.json/);
    assert.match(e.userMessage, /n’a pas été modifié/);
    assert.doesNotMatch(e.userMessage, /TypeError|undefined|stack/);
  }
});

test('domaine inconnu : aucune vérification (pas d’erreur)', () => {
  assert.doesNotThrow(() => assertShape('inconnu', { schemaVersion: 1, x: 'y' }));
});
