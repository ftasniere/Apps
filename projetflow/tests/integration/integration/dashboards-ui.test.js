/** Tableaux de bord (interface) : vue d'ensemble des modules dans la fiche projet et dans le portefeuille. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, until } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';

const page = (env) => env.root.querySelector('main');

async function world() {
  const env = await adminWithData();
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const g = env.app.governance;
  await g.risks.create(project.id, { kind: 'risk', title: 'Fournisseur défaillant', probability: 5, impact: 5, ownerId: env.manager.id });
  await g.decisions.create(project.id, { subject: 'Choix de l’hébergeur' });
  return { ...env, project };
}

test('fiche projet : la synthèse affiche météo, documents, communications, réunions, décisions, risques et méthodes avec liens directs', async () => {
  const env = await world();
  env.app.router.navigate(`/projets/${env.project.id}`);
  const panel = await until(() => page(env).querySelector('[data-role="project-overview"] .grid-2'), { label: 'vue d’ensemble' });
  const text = panel.textContent;
  for (const title of [
    'Météo actuelle',
    'Documents en attente de validation',
    'Communications programmées',
    'Réunions à venir',
    'Décisions en attente',
    'Risques critiques',
    'Méthodes recommandées',
  ])
    assert.ok(text.includes(title), title);
  assert.match(text, /Aucune météo pour ce projet/);
  assert.match(text, /Aucune réunion à venir/);
  const risk = [...panel.querySelectorAll('a')].find((a) => a.textContent === 'Fournisseur défaillant');
  assert.ok(risk.getAttribute('href').startsWith(`#/projets/${env.project.id}/gouvernance/risques?focus=risk%3A`));
  assert.equal(panel.querySelectorAll('h3').length >= 7, true, 'un titre de niveau 3 par volet');
  env.app.stop();
});

test('portefeuille : le volet « autres modules » suit le périmètre et indique les états vides', async () => {
  const env = await world();
  env.app.router.navigate('/portefeuille');
  const panel = await until(() => page(env).querySelector('[data-role="portfolio-overview"] .grid-2'), { label: 'portefeuille' });
  const text = panel.textContent;
  assert.match(text, /Risques critiques \(1\)/);
  assert.match(text, /Décisions en attente \(0\)|Décisions en attente \(1\)/);
  assert.match(text, /Aucun document en retard/);
  assert.match(text, /Aucune communication en retard/);
  assert.match(text, /Météo consolidée/);
  env.app.stop();
});

test('module désactivé : sa section disparaît de la fiche projet', async () => {
  const env = await world();
  await env.app.configuration.settings.setModule('weather', false);
  await env.app.refreshConfig();
  env.app.router.navigate(`/projets/${env.project.id}`);
  const panel = await until(() => page(env).querySelector('[data-role="project-overview"] .grid-2'), { label: 'vue d’ensemble' });
  assert.ok(panel.textContent.includes('Risques critiques'));
  assert.equal(panel.textContent.includes('Météo actuelle'), false, 'la météo désactivée disparaît de la synthèse');
  assert.ok(panel.textContent.includes('Documents en attente de validation'));
  env.app.stop();
});
