import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, dialog, topDialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope } from '../../../src/data/envelope.js';
import { readZip, slideNumbers } from '../../helpers/zip-reader.js';

const page = (env) => env.root.querySelector('main');
const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
const byAction = (scope, action) => scope.querySelector(`[data-action="${action}"]`);

async function world() {
  const downloads = [];
  const env = await adminWithData({ download: (file) => downloads.push(file) });
  const { project } = await env.service.create(
    projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31', sponsorId: env.sponsor.id }),
  );
  return { ...env, project, downloads, weather: env.app.weather };
}
/** Saisie d'une météo par le formulaire : justification pour chaque dimension non verte. */
async function fillAndSave(env, { start = '2026-03-01', end = '2026-03-31' } = {}) {
  const form = await until(() => page(env).querySelector('form[aria-label="Nouvelle météo"]'), { label: 'formulaire' });
  form.elements.start.value = start;
  form.elements.end.value = end;
  form.elements.periodLabel.value = 'Mars 2026';
  for (const dimension of ['planning', 'budget', 'scope', 'quality', 'risks', 'resources', 'stakeholders', 'decisions', 'communication']) {
    const status = form.elements[`status.${dimension}`].value;
    if (status !== 'green') typeInto(form.elements[`justification.${dimension}`], `Motif ${dimension}`);
  }
  typeInto(form.elements.keyMessage, 'Message clé du comité');
  typeInto(form.elements.decisions, 'Valider le budget | 2026-04-15');
  typeInto(form.elements.nextSteps, 'Recette utilisateur');
  form.requestSubmit();
}

test('onglet « Météo » de la fiche projet : carte, boutons, et création d’une météo par le formulaire', async () => {
  const env = await world();
  env.app.router.navigate(`/projets/${env.project.id}/meteo`);
  const tab = await until(() => [...page(env).querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Météo'), {
    label: 'onglet météo',
  });
  assert.ok(tab);
  await until(() => byAction(page(env), 'update-weather'), { label: 'boutons' });
  for (const action of ['update-weather', 'generate-weather-pptx', 'weather-history']) assert.ok(byAction(page(env), action), action);
  assert.match(page(env).textContent, /Aucune météo pour ce projet/);
  env.app.router.navigate(`/meteo/${env.project.id}/nouvelle`);
  await fillAndSave(env);
  await until(() => disk(env, 'project-weather.json').weathers.length === 1, { label: 'météo enregistrée' });
  const stored = disk(env, 'project-weather.json').weathers[0];
  assert.equal(stored.state, 'draft');
  assert.equal(stored.keyMessage, 'Message clé du comité');
  assert.equal(stored.decisionsRequested[0].dueDate, '2026-04-15');
  assert.ok(env.app.audit);
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'weather.create'), { label: 'journal' });
  env.app.stop();
});

test('formulaire : statut global recalculé en direct, justification exigée, dérogation justifiée, validation figeant la météo', async () => {
  const env = await world();
  await env.app.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Critique',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  env.app.router.navigate(`/meteo/${env.project.id}/nouvelle`);
  const form = await until(() => page(env).querySelector('form[aria-label="Nouvelle météo"]'), { label: 'formulaire' });
  assert.match(page(env).querySelector('[data-role="global-status"]').textContent, /Rouge/, 'risque critique ⇒ global rouge');
  form.elements['status.quality'].value = 'amber';
  form.elements['status.quality'].dispatchEvent(new window.Event('change', { bubbles: true }));
  form.elements.start.value = '2026-03-01';
  form.elements.end.value = '2026-03-31';
  form.requestSubmit();
  await until(() => /justification est obligatoire/.test(page(env).querySelector('.form-error')?.textContent ?? ''), {
    label: 'justification exigée',
  });
  assert.equal(disk(env, 'project-weather.json').weathers.length, 0);
  for (const dimension of ['planning', 'budget', 'scope', 'quality', 'risks', 'resources', 'stakeholders', 'decisions', 'communication'])
    if (form.elements[`status.${dimension}`].value !== 'green') typeInto(form.elements[`justification.${dimension}`], `Motif ${dimension}`);
  form.elements.overrideStatus.value = 'amber';
  form.requestSubmit();
  await until(() => /dérogation du statut global exige une justification/.test(page(env).querySelector('.form-error')?.textContent ?? ''), {
    label: 'dérogation justifiée',
  });
  typeInto(form.elements.overrideJustification, 'Décision du comité de pilotage');
  form.requestSubmit();
  await until(() => disk(env, 'project-weather.json').weathers.length === 1, { label: 'météo créée' });
  const stored = disk(env, 'project-weather.json').weathers[0];
  assert.deepEqual(
    [stored.computedGlobalStatus, stored.globalStatus, stored.globalOverride.justification],
    ['red', 'amber', 'Décision du comité de pilotage'],
  );
  await until(() => byAction(page(env), 'validate-weather'), { label: 'bouton valider' });
  click(byAction(page(env), 'validate-weather'));
  click(byAction(await until(topDialog), 'confirm'));
  await until(() => disk(env, 'project-weather.json').weathers[0].state === 'validated', { label: 'validée' });
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'weather.validate'), { label: 'journal de validation' });
  await until(() => !dialog() && page(env).querySelector('[data-role="weather-card"]'), { label: 'retour au tableau de bord' });
  env.app.router.navigate(`/meteo/${env.project.id}`);
  await until(() => page(env).querySelector('[data-role="weather-card"][data-status="amber"]'), { label: 'carte globale' });
  assert.equal(page(env).querySelectorAll('[data-dimension]').length, 9, 'une carte par dimension');
  assert.match(page(env).textContent, /Dérogation au calcul/);
  assert.ok(page(env).querySelector('[data-kpi="progress"]') && page(env).querySelector('[data-kpi="actions"]'));
  env.app.router.navigate(`/meteo/${env.project.id}/${stored.id}/modifier`);
  await until(() => /plus modifiable/.test(page(env).textContent), { label: 'météo figée' });
  assert.ok([...page(env).querySelectorAll('form select')].every((s) => s.disabled));
  env.app.stop();
});

test('historique : graphique en SVG accessible avec tableau équivalent, matrice et comparaison', async () => {
  const env = await world();
  const dims = (await env.weather.weather.evaluate(env.project.id)).dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' }));
  for (const [start, end, label] of [
    ['2026-03-01', '2026-03-31', 'Mars 2026'],
    ['2026-04-01', '2026-04-30', 'Avril 2026'],
  ]) {
    const w = await env.weather.weather.create({
      projectId: env.project.id,
      period: { start, end, label },
      dimensions: [...dims, { code: 'quality', status: label === 'Mars 2026' ? 'red' : 'amber', justification: 'Qualité' }],
    });
    await env.weather.weather.validate(w.id);
  }
  env.app.router.navigate(`/meteo/${env.project.id}/historique`);
  const chart = await until(() => page(env).querySelector('svg.weather-chart'), { label: 'graphique' });
  assert.ok(chart.querySelector('title') && chart.querySelector('desc'));
  const points = [...chart.querySelectorAll('[data-weather]')];
  assert.equal(points.length, 2);
  assert.ok(points.every((p) => p.getAttribute('tabindex') === '0' && /: (Vert|Orange|Rouge)$/.test(p.getAttribute('aria-label'))));
  assert.match(page(env).textContent, /Statuts par dimension et par période/);
  assert.match(page(env).textContent, /Données du graphique/);
  const matrix = page(env).querySelector('[data-role="weather-matrix"]');
  assert.equal(matrix.querySelectorAll('tbody tr').length, 9);
  assert.match(matrix.textContent, /Qualité[^]*Rouge[^]*Orange/);
  assert.match(page(env).textContent, /Météos et comparaison avec la période précédente/);
  env.app.stop();
});

test('présentation : aperçu des diapositives, sélection des sections, génération et téléchargement ; journal affiché', async () => {
  const env = await world();
  const dims = (await env.weather.weather.evaluate(env.project.id)).dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' }));
  const w = await env.weather.weather.create({
    projectId: env.project.id,
    period: { start: '2026-03-01', end: '2026-03-31', label: 'Mars 2026' },
    dimensions: dims,
    keyMessage: 'Message clé',
    decisionsRequested: [{ text: 'Valider le budget' }],
  });
  await env.weather.weather.validate(w.id);
  env.app.router.navigate(`/meteo/${env.project.id}/presentation`);
  await until(() => page(env).querySelector('[data-role="preview-host"] svg'), { label: 'aperçu' });
  const count = page(env).querySelector('[data-role="preview-count"]').textContent;
  assert.match(count, /\d+ diapositive\(s\)/);
  const svgs = [...page(env).querySelectorAll('.pptx-slide__svg')];
  assert.ok(svgs.length >= 4 && svgs.every((s) => /^Diapositive \d+ : /.test(s.getAttribute('aria-label'))));
  assert.ok(page(env).querySelectorAll('.pptx-slide__text summary').length === svgs.length, 'version texte de chaque diapositive');
  // Décocher une section : l'aperçu se met à jour.
  const box = page(env).querySelector('input[name="section.s-annexes"]');
  box.checked = false;
  box.dispatchEvent(new window.Event('change', { bubbles: true }));
  await until(
    () =>
      page(env).querySelectorAll('.pptx-slide__svg').length === svgs.length - 1 ||
      /masquée/.test(page(env).querySelector('[data-role="preview-count"]').textContent),
    { label: 'aperçu mis à jour' },
  );
  click(byAction(page(env), 'generate-pptx'));
  const dlg = await until(topDialog, { label: 'fenêtre de génération' });
  assert.ok(dlg.querySelector('input[name="mode"][value="download"]') && dlg.querySelector('input[name="mode"][value="both"]'));
  click(byAction(dlg, 'run-generation'));
  await until(() => /Présentation générée : Meteo-PRJ-2026-001-2026-03-31\.pptx/.test(dlg.textContent), { label: 'génération terminée' });
  assert.equal(env.downloads.length, 1);
  assert.match(dlg.textContent, /Aucune donnée n’a quitté votre poste/);
  const files = readZip(env.downloads[0].bytes);
  assert.ok(slideNumbers(files).length >= 4);
  click(byAction(dlg, 'cancel'));
  await until(() => /Meteo-PRJ-2026-001-2026-03-31\.pptx/.test(page(env).textContent) && /Réussie/.test(page(env).textContent), {
    label: 'journal',
  });
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'weather.generate'), { label: 'journal de génération' });
  env.app.stop();
});

test('modèles de présentation : liste, duplication, édition, suppression (Administrateur) ; un Utilisateur ne génère pas', async () => {
  const env = await world();
  env.app.router.navigate('/parametres/presentations');
  await until(() => byAction(page(env), 'duplicate-template'), { label: 'liste des modèles' });
  assert.match(page(env).textContent, /Modèle standard/);
  assert.equal(byAction(page(env), 'delete-template'), null, 'modèle standard : ni modification ni suppression');
  click(byAction(page(env), 'duplicate-template'));
  await until(() => byAction(page(env), 'edit-template'), { label: 'copie créée' });
  assert.equal(disk(env, 'presentation-templates.json').templates.length, 1);
  const id = disk(env, 'presentation-templates.json').templates[0].id;
  env.app.router.navigate(`/parametres/presentations/${id}`);
  const form = await until(() => page(env).querySelector('form[aria-label="Modifier le modèle"]'), { label: 'éditeur' });
  typeInto(form.elements.name, 'Flash comité');
  click(byAction(page(env), 'add-slide'));
  await until(() => page(env).querySelectorAll('[data-slide]').length === 11, { label: 'diapositive ajoutée' });
  click([...page(env).querySelectorAll('[data-action="add-block"]')].at(-1));
  await until(() => page(env).querySelector('[data-block]'), { label: 'bloc ajouté' });
  click(byAction(page(env), 'save-template'));
  await until(() => disk(env, 'presentation-templates.json').templates[0].name === 'Flash comité', { label: 'modèle enregistré' });
  assert.equal(disk(env, 'presentation-templates.json').templates[0].slides.length, 11);
  await until(() => byAction(page(env), 'delete-template'), { label: 'liste' });
  click(byAction(page(env), 'delete-template'));
  click(byAction(await until(topDialog), 'confirm'));
  await until(() => disk(env, 'presentation-templates.json').templates.length === 0, { label: 'modèle supprimé' });
  await switchRole(env, 'user');
  env.app.router.navigate(`/meteo/${env.project.id}`);
  await until(() => page(env).querySelector('[data-role="weather-card"]'), { label: 'carte' });
  assert.equal(byAction(page(env), 'new-weather'), null);
  env.app.router.navigate(`/meteo/${env.project.id}/presentation`);
  await until(() => /pas encore de météo|réservée aux Gestionnaires/.test(page(env).textContent), { label: 'génération réservée' });
  assert.equal(byAction(page(env), 'generate-pptx'), null);
  env.app.stop();
});

test('règles de la météo : Administrateur seulement, enregistrement validé', async () => {
  const env = await world();
  env.app.router.navigate('/parametres/meteo');
  const form = await until(() => page(env).querySelector('form[aria-label="Règles de la météo"]'), { label: 'règles' });
  form.elements['budget.amberSpentPercent'].value = '95';
  form.elements['budget.redSpentPercent'].value = '90';
  form.requestSubmit();
  await until(() => /plus sévère/.test(page(env).querySelector('.form-error')?.textContent ?? ''), { label: 'cohérence des seuils' });
  form.elements['budget.amberSpentPercent'].value = '70';
  form.elements['budget.redSpentPercent'].value = '85';
  form.requestSubmit();
  await until(() => disk(env, 'project-weather.json').weatherSettings[0]?.thresholds.budget.amberSpentPercent === 70, {
    label: 'règles enregistrées',
  });
  await switchRole(env, 'manager');
  env.app.router.navigate('/parametres/meteo');
  await until(() => !page(env).querySelector('form[aria-label="Règles de la météo"]'), { label: 'accès refusé' });
  assert.equal(page(env).querySelector('form[aria-label="Règles de la météo"]'), null);
  env.app.stop();
});
