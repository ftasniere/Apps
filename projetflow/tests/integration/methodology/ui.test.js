/** Écrans de la boîte à outils méthodologique (jsdom) : bibliothèque, fiche, formulaire, recommandations, projet, réglages, droits. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, topDialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const page = (env) => env.root.querySelector('main');
const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
const byAction = (scope, action) => scope.querySelector(`[data-action="${action}"]`);
const card = (extra = {}) => ({
  title: 'Registre des risques',
  shortDescription: 'Suivre les risques du projet',
  phase: 'planning',
  category: 'risks',
  type: 'method',
  keywords: ['risque'],
  steps: [{ id: 'st1', title: 'Identifier', description: 'Atelier' }],
  longDescription: [{ type: 'paragraph', text: '<img src=x onerror=alert(1)> contenu' }],
  ...extra,
});

async function world() {
  const env = await adminWithData();
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const m = env.app.methodology;
  const published = async (extra) => {
    const c = await m.cards.create(card(extra));
    await m.reviews.requestReview(c.id, { reviewerIds: [env.manager.id], validatorId: env.sponsor.id });
    await m.reviews.respond(c.id, { decision: 'accepted', reviewerId: env.manager.id });
    await m.reviews.validate(c.id, { decision: 'approved' });
    return m.reviews.publish(c.id);
  };
  return { ...env, project, m, published };
}

test('bibliothèque : liste, recherche, filtre, vue tableau, favori, compteur et navigation du module', async () => {
  const env = await world();
  const a = await env.published();
  await env.published({
    title: 'Plan de communication',
    shortDescription: 'Diffuser l’information',
    longDescription: [],
    category: 'communication',
    keywords: ['plan'],
    phase: 'launch',
  });
  env.app.router.navigate('/methodes');
  await until(() => page(env).querySelector('article[data-card-id]'), { label: 'cartes' });
  assert.equal(page(env).querySelector('h1').textContent, 'Boîte à outils méthodologique');
  assert.match(page(env).querySelector('[data-role="result-count"]').textContent, /2 fiche\(s\)/);
  assert.ok(page(env).querySelector('nav a[aria-current="page"]'));
  const form = page(env).querySelector('form[role="search"]');
  typeInto(form.elements.text, 'risque');
  form.requestSubmit();
  await until(() => /1 fiche\(s\)/.test(page(env).querySelector('[data-role="result-count"]').textContent), { label: 'filtré' });
  assert.doesNotMatch(page(env).querySelector('[data-role="results"]').textContent, /Plan de communication/);
  click(byAction(page(env), 'toggle-view'));
  await until(() => page(env).querySelector('table tbody tr'), { label: 'tableau' });
  click(byAction(page(env), 'toggle-view'));
  await until(() => byAction(page(env), 'favorite'), { label: 'cartes' });
  click(byAction(page(env), 'favorite'));
  await until(() => page(env).querySelector('[data-action="favorite"][aria-pressed="true"]'), { label: 'favori' });
  assert.equal(disk(env, 'methodology.json').cards.length, 2, 'les favoris ne sont jamais écrits dans OneDrive');
  assert.ok(a.id);
  env.app.stop();
});

test('fiche : contenu rendu sans HTML, onglets, création d’une tâche depuis une méthode', async () => {
  const env = await world();
  const c = await env.published();
  env.app.router.navigate(`/methodes/${c.id}`);
  await until(() => page(env).querySelector('[role="tablist"]'), { label: 'fiche' });
  assert.match(page(env).querySelector('h1').textContent, /Registre des risques/);
  assert.equal(page(env).querySelector('img'), null, 'aucun HTML interprété');
  assert.match(page(env).textContent, /<img src=x onerror=alert\(1\)> contenu/);
  assert.deepEqual([...page(env).querySelectorAll('[role="tab"]')].map((t) => t.textContent).slice(0, 3), [
    'Contenu',
    'Informations',
    'Modèles',
  ]);
  click(byAction(page(env), 'create-task'));
  const dlg = await until(topDialog, { label: 'dialogue' });
  assert.match(dlg.textContent, /Créer une tâche depuis une méthode/);
  dlg.querySelector('[name="projectId"]').value = env.project.id;
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'tasks.json').tasks.some((t) => t.name === 'Registre des risques'), { label: 'tâche créée' });
  await until(() => disk(env, 'methodology.json').cards[0].usageStats.tasks === 1, { label: 'compteur' });
  env.app.stop();
});

test('formulaire : création en brouillon par l’interface, erreur explicite si lien javascript:', async () => {
  const env = await world();
  env.app.router.navigate('/methodes/nouvelle');
  await until(() => page(env).querySelector('form[aria-label="Nouvelle fiche"]'), { label: 'formulaire' });
  const form = page(env).querySelector('form[aria-label="Nouvelle fiche"]');
  typeInto(form.elements.title, 'Matrice RACI');
  form.elements.phase.value = 'planning';
  form.elements.category.value = 'stakeholders';
  form.elements.type.value = 'method';
  typeInto(form.elements.linkedDocuments, 'Piège | javascript:alert(1)');
  form.requestSubmit();
  await until(() => /Lien invalide/.test(page(env).textContent), { label: 'erreur de lien' });
  assert.equal(disk(env, 'methodology.json').cards.length, 0);
  typeInto(form.elements.linkedDocuments, 'Guide | https://exemple.test/guide');
  typeInto(form.elements.steps, 'Lister les parties prenantes | Atelier\nAttribuer les rôles');
  form.requestSubmit();
  await until(() => disk(env, 'methodology.json').cards.length === 1, { label: 'fiche créée' });
  const saved = disk(env, 'methodology.json').cards[0];
  assert.equal(saved.status, 'draft');
  assert.deepEqual(
    saved.steps.map((s) => s.title),
    ['Lister les parties prenantes', 'Attribuer les rôles'],
  );
  await until(() => /Matrice RACI/.test(page(env).querySelector('h1')?.textContent ?? ''), { label: 'fiche affichée' });
  env.app.stop();
});

test('projet : panneau « Méthodes recommandées » avec raisons et bouton de création de tâche', async () => {
  const env = await world();
  const c = await env.published({ phase: 'planning' });
  await env.m.taxonomy.saveMap('phaseMapping', { ...(await env.m.taxonomy.get()).phaseMapping, [env.project.phase]: ['planning'] });
  env.app.router.navigate(`/projets/${env.project.id}`);
  await until(() => page(env).querySelector('[role="tablist"]'), { label: 'projet' });
  const tab = [...page(env).querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Méthodes');
  assert.ok(tab);
  click(tab);
  await until(() => page(env).querySelector(`[data-card-id="${c.id}"]`), { label: 'recommandation' });
  assert.match(page(env).querySelector(`[data-card-id="${c.id}"]`).textContent, /Pourquoi : .*Phase/);
  click(page(env).querySelector(`[data-card-id="${c.id}"] [data-action="create-task"]`));
  await until(() => disk(env, 'tasks.json').tasks.some((t) => t.name === 'Registre des risques'), { label: 'tâche' });
  env.app.stop();
});

test('réglages : Administrateur seulement ; Utilisateur : bibliothèque en lecture, aucune action d’écriture', async () => {
  const env = await world();
  await env.published();
  env.app.router.navigate('/parametres/methodes');
  await until(() => page(env).querySelector('form[aria-label="Taxonomie"]'), { label: 'réglages' });
  assert.ok(page(env).querySelector('form[aria-label="Règles de recommandation"]'));
  await switchRole(env, 'user');
  env.app.router.navigate('/parametres/methodes');
  assert.equal(env.win.location.hash, '#/');
  env.app.router.navigate('/methodes');
  await until(() => page(env).querySelector('article[data-card-id]'), { label: 'cartes' });
  assert.equal(byAction(page(env), 'new-card'), null);
  assert.equal(byAction(page(env), 'export-all'), null);
  env.app.router.navigate('/methodes/nouvelle');
  assert.equal(env.win.location.hash, '#/');
  env.app.stop();
});
