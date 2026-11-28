import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, dialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const page = (env) => env.root.querySelector('main');
const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const pf = (env) => env.app.portfolio.portfolio;
const money = (n) => ({ amountMinor: n, currency: 'EUR' });
const key = (el, k) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

async function setup(options) {
  const env = await adminWithData(options);
  const make = async (extra = {}) => (await env.service.create(projectInput(env.manager.id, extra))).project;
  return { ...env, make };
}

test('tableau de bord exécutif : indicateurs consolidés et graphiques SVG accessibles (titre, description, tableau, clavier)', async () => {
  const env = await setup();
  const a = await env.make({ budget: { planned: money(300_000), committed: money(250_000), spent: money(100_000) }, progress: 100 });
  const b = await env.make({
    code: 'PRJ-2026-002',
    budget: { planned: money(100_000), committed: money(120_000), spent: money(50_000) },
    progress: 0,
    status: 'idea',
  });
  const p = await pf(env).createPortfolio({ name: 'Transformation' });
  for (const project of [a, b]) await pf(env).link(project.id, { portfolioId: p.id });
  env.app.router.navigate('/portefeuille');
  await until(() => page(env).querySelector('[data-kpi="progress"]'));
  const value = (id) => page(env).querySelector(`[data-kpi="${id}"] .kpi__value`).textContent;
  assert.equal(value('total'), '2');
  assert.equal(value('progress'), '75 %');
  assert.match(value('planned'), /4\s?000/);
  assert.equal(page(env).querySelectorAll('.kpi').length >= 14, true);
  const chart = page(env).querySelector('figure[data-chart="Projets par statut"]');
  assert.ok(chart.querySelector('svg[role="img"]'));
  assert.match(chart.querySelector('svg title').textContent, /statut/i);
  assert.match(chart.querySelector('svg desc').textContent, /En cours : 1/);
  assert.ok(chart.querySelector('details table'), 'alternative textuelle sous forme de tableau');
  const bars = [...chart.querySelectorAll('.chart__bar')];
  assert.equal(bars.length, 2);
  assert.deepEqual(
    bars.map((x) => x.tabIndex),
    [0, -1],
    'un seul arrêt de tabulation (tabindex itinérant)',
  );
  bars[0].focus();
  key(bars[0], 'ArrowDown');
  assert.equal(document.activeElement, bars[1]);
  assert.match(bars[1].getAttribute('aria-label'), /: 1$/);
  env.app.stop();
});

test('filtres : portefeuille, statut ; filtre enregistrable puis rechargé', async () => {
  const env = await setup();
  const a = await env.make({ name: 'Dans le portefeuille' });
  await env.make({ code: 'PRJ-2026-002', name: 'Hors portefeuille' });
  const p = await pf(env).createPortfolio({ name: 'Transformation' });
  await pf(env).link(a.id, { portfolioId: p.id });
  env.app.router.navigate('/portefeuille');
  const form = await until(() => page(env).querySelector('form[aria-label="Filtres"]'));
  await until(() => page(env).querySelector('[data-kpi="total"]'));
  assert.equal(page(env).querySelector('[data-kpi="total"] .kpi__value').textContent, '2');
  typeInto(form.elements.portfolioId, p.id, 'change');
  form.requestSubmit();
  await until(() => page(env).querySelector('[data-kpi="total"] .kpi__value')?.textContent === '1');
  page(env).querySelector('[data-action="save-view"]').click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="name"]'), 'Mon portefeuille');
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'portfolio.json').savedViews.length === 1);
  await until(() => page(env).querySelector('select[name="view"]'));
  page(env).querySelector('[data-action="reset-filters"]').click();
  await until(() => page(env).querySelector('[data-kpi="total"] .kpi__value')?.textContent === '2');
  const select = page(env).querySelector('select[name="view"]');
  typeInto(select, select.options[1].value, 'change');
  await until(() => page(env).querySelector('[data-kpi="total"] .kpi__value')?.textContent === '1');
  env.app.stop();
});

test('portefeuilles : création par le Gestionnaire, aucune action d’écriture pour l’Utilisateur, référentiels réservés à l’Administrateur', async () => {
  const env = await setup();
  env.app.router.navigate('/portefeuille/liste');
  assert.ok(await until(() => page(env).querySelector('[data-action="new-direction"]')), 'l’Administrateur gère les référentiels');
  await switchRole(env, 'manager');
  env.app.router.navigate('/portefeuille/liste');
  assert.equal((await until(() => page(env).querySelector('[data-action="new-portfolio"]'))).tagName, 'BUTTON');
  assert.equal(page(env).querySelector('[data-action="new-direction"]'), null);
  page(env).querySelector('[data-action="new-portfolio"]').click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="name"]'), 'Transformation 2026');
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'portfolio.json').portfolios.length === 1 && page(env).querySelector('.portfolio-card'));
  assert.match(page(env).querySelector('.portfolio-card').textContent, /Transformation 2026/);
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'portfolio.create'));
  await switchRole(env, 'user');
  env.app.router.navigate('/portefeuille/liste');
  await until(() => page(env).querySelector('.portfolio-card'));
  assert.equal(page(env).querySelector('[data-action="new-portfolio"]'), null);
  env.app.stop();
});

test('fiche portefeuille : rattacher puis détacher un projet, indicateurs mis à jour', async () => {
  const env = await setup();
  const project = await env.make({ name: 'Refonte portail' });
  const p = await pf(env).createPortfolio({ name: 'Transformation' });
  env.app.router.navigate(`/portefeuille/${p.id}`);
  (await until(() => page(env).querySelector('[data-action="link-project"]:not([disabled])'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="projectId"]'), project.id, 'change');
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'portfolio.json').portfolioEntries.length === 1);
  await until(
    () => /Refonte portail/.test(page(env).textContent) && page(env).querySelector('[data-kpi="total"] .kpi__value')?.textContent === '1',
  );
  assert.equal(disk(env, 'projects.json').projects[0].portfolioId, undefined, 'le projet lui-même n’est pas modifié');
  page(env).querySelector('[data-action="unlink"]').click();
  await until(() => disk(env, 'portfolio.json').portfolioEntries.length === 0);
  env.app.stop();
});

test('priorisation : matrice SVG au clavier, classement, poids enregistrés', async () => {
  const env = await setup();
  const a = await env.make({ name: 'Prioritaire' });
  const b = await env.make({ code: 'PRJ-2026-002', name: 'Secondaire' });
  const p = await pf(env).createPortfolio({ name: 'Transformation' });
  await pf(env).link(a.id, { portfolioId: p.id, scores: { value: 5, complexity: 1, urgency: 5 } });
  await pf(env).link(b.id, { portfolioId: p.id, scores: { value: 1, complexity: 5, urgency: 1 } });
  env.app.router.navigate('/portefeuille/priorisation');
  const matrix = await until(() => page(env).querySelector('[data-role="priorization-matrix"] svg'));
  assert.equal(matrix.getAttribute('role'), 'img');
  const bubbles = [...matrix.querySelectorAll('.matrix__bubble')];
  assert.deepEqual(
    bubbles.map((x) => x.dataset.projectId),
    [a.id, b.id],
    'ordre du classement',
  );
  assert.match(bubbles[0].getAttribute('aria-label'), /^1\. Prioritaire : score \d+ sur 100/);
  bubbles[0].focus();
  key(bubbles[0], 'ArrowRight');
  assert.equal(document.activeElement, bubbles[1]);
  key(bubbles[1], 'Enter');
  await until(() => env.app.router.current().path === '/projets/:id');
  env.app.router.navigate('/portefeuille/priorisation');
  const form = await until(() => page(env).querySelector('form[aria-label="Poids des critères"]'));
  for (const [name, value] of Object.entries({ value: 100, complexity: 0, risk: 0, budget: 0, urgency: 0 }))
    typeInto(form.elements[name], String(value));
  form.requestSubmit();
  await until(() => disk(env, 'portfolio.json').scoring.length === 1);
  env.app.stop();
});

test('rapports : génération à l’écran puis exports CSV et PDF journalisés ; l’Utilisateur exporte aussi', async () => {
  const downloads = [];
  const env = await setup({ download: (file) => downloads.push(file) });
  const a = await env.make({ name: 'Refonte portail' });
  const p = await pf(env).createPortfolio({ name: 'Transformation' });
  await pf(env).link(a.id, { portfolioId: p.id });
  env.app.router.navigate('/rapports');
  await until(() => page(env).querySelector('article[data-report="progress"]'));
  assert.match(page(env).querySelector('article').textContent, /Refonte portail/);
  const type = page(env).querySelector('select[name="reportType"]');
  typeInto(type, 'budget', 'change');
  await until(() => page(env).querySelector('article[data-report="budget"]'));
  page(env).querySelector('[data-action="export-csv"]').click();
  await until(() => downloads.length === 1);
  assert.match(downloads[0].filename, /^rapport-budget-.*\.csv$/);
  assert.equal(downloads[0].text.charCodeAt(0), 0xfeff);
  page(env).querySelector('[data-action="export-pdf"]').click();
  await until(() => downloads.length === 2);
  assert.ok(downloads[1].bytes instanceof Uint8Array);
  await until(() => disk(env, 'audit.json').entries.filter((e) => e.action === 'report.export').length === 2);
  await switchRole(env, 'user');
  env.app.router.navigate('/rapports/exports');
  (await until(() => page(env).querySelector('[data-export="risks-json"]'))).click();
  await until(() => downloads.length === 3);
  assert.equal(JSON.parse(downloads[2].text).report.type, 'risks');
  env.app.stop();
});

test('situation figée puis comparaison depuis le tableau de bord', async () => {
  const env = await setup();
  const a = await env.make({ progress: 20 });
  await pf(env).link(a.id, { portfolioId: (await pf(env).createPortfolio({ name: 'T' })).id });
  env.app.router.navigate('/portefeuille');
  (await until(() => page(env).querySelector('[data-action="capture-snapshot"]'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="label"]'), 'Fin T1');
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'portfolio.json').snapshots.length === 1);
  await env.service.update(a.id, { progress: 70 });
  await until(() => page(env).querySelector('select[aria-label="Situation de référence"] option[value^="snp_"]'));
  const select = page(env).querySelector('select[aria-label="Situation de référence"]');
  typeInto(select, select.options[1].value, 'change');
  await until(() => /Avancement pondéré/.test(page(env).textContent) && /Évolution depuis « Fin T1 »/.test(page(env).textContent));
  assert.match(page(env).textContent, /▲ \+50/);
  env.app.stop();
});
