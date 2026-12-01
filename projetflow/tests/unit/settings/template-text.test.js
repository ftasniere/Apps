import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as t from '../../../src/modules/settings/template-text.js';

test('phases, jalons, documents : aller-retour texte ↔ structure', () => {
  assert.deepEqual(t.parsePhases('cadrage | Cadrage\n\n build | Réalisation '), [
    { key: 'cadrage', name: 'Cadrage' },
    { key: 'build', name: 'Réalisation' },
  ]);
  assert.equal(t.formatPhases(t.parsePhases('a | A\nb | B')), 'a | A\nb | B');
  assert.deepEqual(t.parseMilestones('go | Mise en prod | dev, recette'), [
    { key: 'go', name: 'Mise en prod', afterTasks: ['dev', 'recette'] },
  ]);
  assert.deepEqual(t.parseDocuments('cdc | Cahier des charges | spec\nplan | Plan'), [
    { key: 'cdc', title: 'Cahier des charges', type: 'spec' },
    { key: 'plan', title: 'Plan' },
  ]);
});

test('tâches : phase, durée, prédécesseurs avec type et décalage facultatifs', () => {
  const [a, b] = t.parseTasks('analyse | Analyse | cadrage | 3 |\ndev | Développement | build | 5 | analyse, tests:SS:2');
  assert.deepEqual(a, { key: 'analyse', name: 'Analyse', phaseKey: 'cadrage', durationDays: 3, dependsOn: [] });
  assert.deepEqual(b.dependsOn, [{ key: 'analyse' }, { key: 'tests', type: 'SS', lagDays: 2 }]);
  assert.equal(t.formatTasks([a, b]), 'analyse | Analyse | cadrage | 3 | \ndev | Développement | build | 5 | analyse, tests:SS:2');
  assert.equal(t.parseTasks('x | X | | abc |')[0].durationDays, Number.NaN, 'durée illisible : laissée à la validation');
});

test('risques : cotation et stratégie', () => {
  assert.deepEqual(t.parseRisks('delai | Dérive | risk | 3 | 4 | mitigate'), [
    { key: 'delai', title: 'Dérive', kind: 'risk', probability: 3, impact: 4, strategy: 'mitigate' },
  ]);
  assert.equal(t.formatRisks(t.parseRisks('delai | Dérive | risk | 3 | 4 | mitigate')), 'delai | Dérive | risk | 3 | 4 | mitigate');
});
