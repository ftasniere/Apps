import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, check, bootstrapAdminViaUi, boot } from '../../helpers/app.js';
import { projectInput, money } from '../../helpers/project-fixtures.js';
import { formatMoney } from '../../../src/modules/projects/project-model.js';
import { sealEnvelope, parseEnvelope } from '../../../src/data/envelope.js';

const page = (env) => env.root.querySelector('main');
const rows = (env) => [...page(env).querySelectorAll('tr[data-project-id]')];
const codes = (env) => rows(env).map((r) => r.firstElementChild.textContent);
const filterForm = (env) => page(env).querySelector('form[role="search"]');
const kpi = (env, id) => page(env).querySelector(`[data-kpi="${id}"] .kpi__value`)?.textContent;
const waitCodes = (env, expected) =>
  until(() => JSON.stringify(codes(env)) === JSON.stringify(expected), { label: `liste ${expected}` }).catch((e) =>
    assert.deepEqual(codes(env), expected, e.message),
  );

async function seedFive(env) {
  const { resource: second } = await env.service.createResource({ displayName: 'Robin Test' });
  const make = (overrides) => env.service.create(projectInput(env.manager.id, overrides));
  await make({
    code: 'PRJ-A',
    name: 'Refonte portail',
    status: 'in_progress',
    priority: 'high',
    plannedStart: '2026-01-05',
    plannedEnd: '2026-02-01',
    progress: 40,
    budget: { planned: money(10_000_000), committed: money(6_000_000), spent: money(4_000_000) },
  });
  await make({
    code: 'PRJ-B',
    name: 'Migration messagerie',
    status: 'at_risk',
    priority: 'low',
    plannedStart: '2026-02-01',
    plannedEnd: '2026-12-01',
    progress: 20,
    budget: { planned: money(5_000_000), committed: money(6_000_000), spent: money(1_000_000) },
  });
  await make({
    code: 'PRJ-C',
    name: 'Audit sécurité',
    status: 'closed',
    priority: 'medium',
    plannedStart: '2025-10-01',
    plannedEnd: '2026-01-15',
    actualEnd: '2026-01-20',
    progress: 100,
    budget: { planned: money(2_000_000), committed: money(2_000_000), spent: money(1_900_000) },
  });
  await make({
    code: 'PRJ-D',
    name: 'Étude data lake',
    status: 'study',
    priority: 'critical',
    managerId: second.id,
    plannedStart: '2026-04-01',
    plannedEnd: '2026-08-31',
    progress: 0,
    budget: { planned: money(500_000), committed: money(0), spent: money(0) },
  });
  await make({ code: 'PRJ-E', name: 'Ancien outil', status: 'closed', priority: 'low', progress: 100, budget: undefined });
  return { second };
}

test('liste : projets, compteur annoncé, tri par colonne avec aria-sort', async () => {
  const env = await adminWithData();
  await seedFive(env);
  env.app.router.navigate('/projets');
  await until(() => rows(env).length === 5);
  assert.deepEqual(codes(env), ['PRJ-E', 'PRJ-C', 'PRJ-D', 'PRJ-B', 'PRJ-A']);
  const status = page(env).querySelector('[data-role="result-count"]');
  assert.equal(status.getAttribute('role'), 'status');
  assert.match(status.textContent, /5 projet\(s\) — 5 affiché\(s\)/);
  const th = (key) => page(env).querySelector(`[data-sort="${key}"]`).closest('th');
  assert.equal(th('name').getAttribute('aria-sort'), 'ascending');
  assert.equal(th('code').getAttribute('aria-sort'), 'none');
  page(env).querySelector('[data-sort="code"]').click();
  await until(() => th('code').getAttribute('aria-sort') === 'ascending');
  assert.deepEqual(codes(env), ['PRJ-A', 'PRJ-B', 'PRJ-C', 'PRJ-D', 'PRJ-E']);
  page(env).querySelector('[data-sort="code"]').click();
  await until(() => th('code').getAttribute('aria-sort') === 'descending');
  assert.deepEqual(codes(env), ['PRJ-E', 'PRJ-D', 'PRJ-C', 'PRJ-B', 'PRJ-A']);
  assert.equal(filterForm(env).elements.sortKey.value, 'code', 'les listes de tri suivent l’en-tête');
  env.app.stop();
});

test('recherche par nom et par code, insensible aux accents et à la casse', async () => {
  const env = await adminWithData();
  await seedFive(env);
  env.app.router.navigate('/projets');
  await until(() => rows(env).length === 5);
  typeInto(filterForm(env).elements.text, 'etude');
  await waitCodes(env, ['PRJ-D']);
  typeInto(filterForm(env).elements.text, 'prj-b');
  await waitCodes(env, ['PRJ-B']);
  typeInto(filterForm(env).elements.text, 'introuvable');
  await until(() => /Aucun projet ne correspond/.test(page(env).textContent));
  assert.equal(rows(env).length, 0);
  env.app.stop();
});

test('filtres : statut, responsable, priorité, période, budget, en retard, à risque, archivés, réinitialisation', async () => {
  const env = await adminWithData();
  const { second } = await seedFive(env);
  env.app.router.navigate('/projets');
  await until(() => rows(env).length === 5);
  const f = () => filterForm(env);
  const box = (name, value) => f().querySelector(`input[name="${name}"][value="${value}"]`);

  check(box('statuses', 'closed'));
  await waitCodes(env, ['PRJ-E', 'PRJ-C']);
  check(box('statuses', 'closed'), false);

  typeInto(f().elements.managerId, second.id, 'change');
  await waitCodes(env, ['PRJ-D']);
  typeInto(f().elements.managerId, '', 'change');

  check(box('priorities', 'high'));
  check(box('priorities', 'critical'));
  await waitCodes(env, ['PRJ-D', 'PRJ-A']);
  check(box('priorities', 'high'), false);
  check(box('priorities', 'critical'), false);

  typeInto(f().elements.dateFrom, '2026-07-01', 'change');
  typeInto(f().elements.dateTo, '2026-12-31', 'change');
  await waitCodes(env, ['PRJ-E', 'PRJ-D', 'PRJ-B']);
  typeInto(f().elements.dateFrom, '', 'change');
  typeInto(f().elements.dateTo, '', 'change');

  typeInto(f().elements.budgetMin, '60 000', 'change');
  typeInto(f().elements.budgetMax, '120 000', 'change');
  await waitCodes(env, ['PRJ-A']);
  typeInto(f().elements.budgetMin, '', 'change');
  typeInto(f().elements.budgetMax, '', 'change');

  check(f().elements.late);
  await waitCodes(env, ['PRJ-A']);
  check(f().elements.late, false);
  check(f().elements.atRisk);
  await waitCodes(env, ['PRJ-B']);
  check(f().elements.atRisk, false);

  const archivedTarget = (await env.service.list({ statuses: ['closed'] })).items[0];
  await env.service.archive(archivedTarget.id);
  check(f().elements.includeArchived);
  await until(() => rows(env).length === 5);
  check(f().elements.includeArchived, false);
  await until(() => rows(env).length === 4);

  check(box('statuses', 'study'));
  await waitCodes(env, ['PRJ-D']);
  page(env).querySelector('[data-action="reset-filters"]').click();
  await until(() => rows(env).length === 4);
  assert.equal(box('statuses', 'study').checked, false);
  env.app.stop();
});

test('chargement progressif : pages de 20, « Afficher plus » ajoute les suivants', async () => {
  const env = await adminWithData();
  for (let i = 1; i <= 25; i += 1)
    await env.service.create(
      projectInput(env.manager.id, { code: `PRJ-${String(i).padStart(3, '0')}`, name: `Projet ${String(i).padStart(2, '0')}` }),
    );
  env.app.router.navigate('/projets');
  await until(() => rows(env).length === 20);
  assert.match(page(env).querySelector('[data-role="result-count"]').textContent, /25 projet\(s\) — 20 affiché\(s\)/);
  const more = page(env).querySelector('[data-action="show-more"]');
  assert.match(more.textContent, /5 restant/);
  more.click();
  await until(() => rows(env).length === 25);
  assert.equal(page(env).querySelector('[data-action="show-more"]'), null);
  env.app.stop();
});

test('vue « Cartes » : cartes accessibles avec avancement et échéance en retard', async () => {
  const env = await adminWithData();
  await seedFive(env);
  env.app.router.navigate('/projets');
  await until(() => rows(env).length === 5);
  page(env).querySelector('[data-view="cards"]').click();
  await until(() => page(env).querySelectorAll('.project-card').length === 5);
  assert.equal(page(env).querySelector('[data-view="cards"]').getAttribute('aria-pressed'), 'true');
  const card = page(env).querySelector('.project-card a[href]');
  assert.match(card.getAttribute('href'), /^#\/projets\/prj_/);
  assert.ok(page(env).querySelector('.project-card progress'));
  assert.match(page(env).querySelector('.project-card .late')?.textContent ?? '', /en retard/);
  assert.ok(
    page(env).querySelector('.project-card__badges').textContent.includes('Priorité'),
    'priorité en texte, pas seulement en couleur',
  );
  env.app.stop();
});

test('codes en double (deux postes en parallèle) : avertissement dans la liste', async () => {
  const env = await adminWithData();
  await env.service.create(projectInput(env.manager.id, { code: 'DUP-1', name: 'Premier' }));
  const file = parseEnvelope(env.mockFs.getFileText(env.folder, 'projects.json'));
  const other = await sealEnvelope(
    { ...file, projects: [...file.projects, { ...file.projects[0], id: 'prj_AUTRE', name: 'Second poste', code: 'dup-1' }] },
    { now: env.clock.t, updatedBy: 'usr_AUTRE' },
  );
  env.mockFs.setFile(env.folder, 'projects.json', JSON.stringify(other));
  env.app.router.navigate('/projets');
  await until(() => /Codes en double détectés/.test(page(env).textContent));
  assert.match(page(env).textContent, /DUP-1/);
  env.app.stop();
});

test('modification d’un autre poste : la liste affichée se met à jour après la synchronisation', async () => {
  const env = await adminWithData();
  await env.service.create(projectInput(env.manager.id, { code: 'LOC-1', name: 'Local' }));
  env.app.router.navigate('/projets');
  await until(() => rows(env).length === 1);
  const file = parseEnvelope(env.mockFs.getFileText(env.folder, 'projects.json'));
  const other = await sealEnvelope(
    { ...file, projects: [...file.projects, { ...file.projects[0], id: 'prj_DISTANT', code: 'DIS-1', name: 'Venu d’un autre poste' }] },
    { now: env.clock.t, updatedBy: 'usr_AUTRE' },
  );
  env.mockFs.setFile(env.folder, 'projects.json', JSON.stringify(other));
  await env.app.onedrive.engine.refresh();
  await until(() => rows(env).length === 2);
  assert.ok(codes(env).includes('DIS-1'));
  env.app.stop();
});

test('dossier OneDrive non connecté : message clair et accès à l’état de la connexion', async () => {
  const env = await boot();
  await bootstrapAdminViaUi(env);
  env.app.router.navigate('/projets');
  const block = await until(() => page(env).querySelector('[data-role="not-connected"]'));
  assert.match(block.textContent, /n’est pas connecté/);
  block.querySelector('button').click();
  assert.equal(env.win.location.hash, '#/parametres/emplacement');
  env.app.stop();
});

test('tableau de bord : les dix indicateurs sont corrects', async () => {
  const env = await adminWithData();
  await seedFive(env);
  const closedId = (await env.service.list({ statuses: ['closed'] })).items.find((p) => p.code === 'PRJ-E').id;
  await env.service.archive(closedId);
  await switchRole(env, 'manager');
  env.app.router.navigate('/projets/tableau-de-bord');
  await until(() => kpi(env, 'total'));
  const eur = (amountMinor) => formatMoney({ amountMinor, currency: 'EUR' });
  assert.equal(kpi(env, 'total'), '4');
  assert.match(page(env).querySelector('[data-kpi="total"]').textContent, /1 archivé/);
  assert.equal(kpi(env, 'late'), '1');
  assert.equal(kpi(env, 'at-risk'), '1');
  assert.equal(kpi(env, 'committed'), eur(14_000_000));
  assert.equal(kpi(env, 'spent'), eur(6_900_000));
  assert.equal(kpi(env, 'variance'), eur(3_500_000));
  assert.equal(kpi(env, 'progress'), '20 %');
  assert.equal(kpi(env, 'critical-risks'), '0');
  assert.equal(kpi(env, 'pending-decisions'), '0');
  const statusTable = [...page(env).querySelectorAll('table')].find(
    (t) => t.querySelector('caption')?.textContent === 'Répartition des projets par statut',
  );
  const byLabel = Object.fromEntries(
    [...statusTable.querySelectorAll('tbody tr')].map((r) => [r.firstElementChild.textContent, r.lastElementChild.textContent]),
  );
  assert.deepEqual(
    [byLabel['En cours'], byLabel['En risque'], byLabel['Clôturé'], byLabel['Étude'], byLabel['Archivé'], byLabel['Idée']],
    ['1', '1', '1', '1', '1', '0'],
  );
  assert.equal(Object.keys(byLabel).length, 10);
  assert.match(page(env).textContent, /Refonte portail/, 'projet en retard listé');
  env.app.stop();
});
