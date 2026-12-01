import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portfolioEnv, rejects } from '../../helpers/portfolio-env.js';

const money = (n) => ({ amountMinor: n, currency: 'EUR' });
const base = async (env) => {
  const portfolio = await env.mgr.portfolio.createPortfolio({ name: 'Transformation', ownerId: env.manager.id, year: 2026 });
  const program = await env.mgr.portfolio.createProgram({ name: 'Digital', portfolioId: portfolio.id });
  const direction = await env.adm.portfolio.createDirection({ name: 'DSI' });
  const objective = await env.adm.portfolio.createObjective({ label: 'Croissance', weight: 8 });
  return { portfolio, program, direction, objective };
};

test('création d’un portefeuille : persisté, journalisé (recopié dans audit.json), droits', async () => {
  const env = await portfolioEnv();
  const p = await env.mgr.portfolio.createPortfolio({ name: 'Transformation', ownerId: env.manager.id });
  assert.match(p.id, /^pfl_/);
  assert.equal(env.disk('portfolio.json').portfolios[0].name, 'Transformation');
  assert.equal(env.disk('portfolio.json').schemaVersion, 2);
  const entry = env.sharedAudit().find((e) => e.action === 'portfolio.create');
  assert.deepEqual([entry.objectId, entry.newValue.name], [p.id, 'Transformation']);
  await assert.rejects(env.usr.portfolio.createPortfolio({ name: 'Piratage' }), rejects('E_FORBIDDEN'));
  await assert.rejects(env.mgr.portfolio.createPortfolio({ name: ' ' }), rejects('E_VALIDATION'));
  assert.equal((await env.usr.portfolio.listPortfolios()).length, 1, 'lecture ouverte à tous');
  await env.mgr.portfolio.updatePortfolio(p.id, { name: 'Transformation 2026' });
  await env.mgr.portfolio.archivePortfolio(p.id);
  assert.equal((await env.usr.portfolio.listPortfolios()).length, 0);
  assert.equal((await env.usr.portfolio.listPortfolios({ includeArchived: true })).length, 1);
  assert.deepEqual(
    env
      .sharedAudit()
      .map((e) => e.action)
      .filter((a) => a.startsWith('portfolio.')),
    ['portfolio.create', 'portfolio.update', 'portfolio.archive'],
  );
});

test('programmes et initiatives : rattachement hiérarchique contrôlé, suppression refusée si utilisés', async () => {
  const env = await portfolioEnv();
  const { portfolio, program } = await base(env);
  await assert.rejects(env.mgr.portfolio.createProgram({ name: 'Orphelin', portfolioId: 'pfl_X' }), rejects('E_VALIDATION'));
  const initiative = await env.mgr.portfolio.createInitiative({ name: 'Refonte portail', programId: program.id });
  await assert.rejects(env.mgr.portfolio.createInitiative({ name: 'Orpheline', programId: 'prg_X' }), rejects('E_VALIDATION'));
  assert.deepEqual(
    (await env.usr.portfolio.listPrograms(portfolio.id)).map((p) => p.name),
    ['Digital'],
  );
  assert.deepEqual(
    (await env.usr.portfolio.listInitiatives(program.id)).map((i) => i.name),
    ['Refonte portail'],
  );
  const project = await env.mk();
  await env.mgr.portfolio.link(project.id, { portfolioId: portfolio.id, programId: program.id, initiativeId: initiative.id });
  await assert.rejects(env.mgr.portfolio.removeProgram(program.id), rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.portfolio.removeInitiative(initiative.id), rejects('E_VALIDATION'));
  await env.mgr.portfolio.unlink(project.id);
  await env.mgr.portfolio.removeInitiative(initiative.id);
  await env.mgr.portfolio.removeProgram(program.id);
  assert.equal(env.disk('portfolio.json').programs.length, 0);
});

test('référentiels (directions, objectifs stratégiques) : Administrateur seulement', async () => {
  const env = await portfolioEnv();
  await assert.rejects(env.mgr.portfolio.createDirection({ name: 'DSI' }), rejects('E_FORBIDDEN'));
  await assert.rejects(env.mgr.portfolio.createObjective({ label: 'X', weight: 5 }), rejects('E_FORBIDDEN'));
  const d = await env.adm.portfolio.createDirection({ name: 'DSI' });
  const o = await env.adm.portfolio.createObjective({ label: 'Croissance', weight: 8 });
  await assert.rejects(env.adm.portfolio.createObjective({ label: 'Hors échelle', weight: 11 }), rejects('E_VALIDATION'));
  assert.deepEqual([(await env.usr.portfolio.listDirections()).length, (await env.usr.portfolio.listObjectives()).length], [1, 1]);
  await env.adm.portfolio.updateObjective(o.id, { weight: 9 });
  await env.adm.portfolio.archiveObjective(o.id);
  await env.adm.portfolio.archiveDirection(d.id);
  assert.equal((await env.usr.portfolio.listObjectives()).length, 0);
  assert.ok(env.sharedAudit().some((e) => e.action === 'objective.archive'));
});

test('rattachement d’un projet : enregistrement séparé, projet intact, relecture, détachement', async () => {
  const env = await portfolioEnv();
  const { portfolio, program, direction, objective } = await base(env);
  const project = await env.mk();
  const projectsBefore = JSON.stringify(env.disk('projects.json').projects);
  const entry = await env.mgr.portfolio.link(project.id, {
    portfolioId: portfolio.id,
    programId: program.id,
    directionId: direction.id,
    objectiveIds: [objective.id],
    scores: { value: 4, complexity: 2, urgency: 5 },
  });
  assert.equal(entry.projectId, project.id);
  assert.equal(JSON.stringify(env.disk('projects.json').projects), projectsBefore, 'aucune donnée projet dupliquée ni modifiée');
  assert.equal(env.disk('portfolio.json').portfolioEntries.length, 1);
  await env.mgr.portfolio.link(project.id, {
    portfolioId: portfolio.id,
    programId: program.id,
    directionId: direction.id,
    objectiveIds: [],
  });
  assert.equal(env.disk('portfolio.json').portfolioEntries.length, 1, 'un seul rattachement par projet (mise à jour)');
  await assert.rejects(env.mgr.portfolio.link(project.id, { portfolioId: portfolio.id, programId: 'prg_X' }), rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.portfolio.link('prj_INCONNU', { portfolioId: portfolio.id }), rejects('E_NOT_FOUND'));
  await assert.rejects(env.usr.portfolio.link(project.id, { portfolioId: portfolio.id }), rejects('E_FORBIDDEN'));
  await env.mgr.portfolio.unlink(project.id);
  assert.equal(env.disk('portfolio.json').portfolioEntries.length, 0);
  assert.equal(env.disk('projects.json').projects.length, 1);
  assert.deepEqual(
    env
      .sharedAudit()
      .map((e) => e.action)
      .filter((a) => /^portfolio\.(link|unlink)/.test(a)),
    ['portfolio.link', 'portfolio.link', 'portfolio.unlink'],
  );
});

test('un projet archivé ne peut plus être rattaché ; un portefeuille archivé n’accepte plus de projet', async () => {
  const env = await portfolioEnv();
  const { portfolio } = await base(env);
  const project = await env.mk();
  await env.as('manager').service.update(project.id, { status: 'closed' });
  await env.as('manager').service.archive(project.id);
  await assert.rejects(env.mgr.portfolio.link(project.id, { portfolioId: portfolio.id }), rejects('E_LOCKED'));
  const open = await env.mk({ code: 'PRJ-2026-002' });
  await env.mgr.portfolio.archivePortfolio(portfolio.id);
  await assert.rejects(env.mgr.portfolio.link(open.id, { portfolioId: portfolio.id }), rejects('E_VALIDATION'));
});

test('indicateurs consolidés : budget, avancement pondéré, risques, décisions, jalons, valeur stratégique', async () => {
  const env = await portfolioEnv();
  const { portfolio, objective } = await base(env);
  const a = await env.mk({ budget: { planned: money(300_000), committed: money(250_000), spent: money(100_000) }, progress: 100 });
  const b = await env.mk({
    code: 'PRJ-2026-002',
    budget: { planned: money(100_000), committed: money(120_000), spent: money(50_000) },
    progress: 0,
  });
  for (const p of [a, b]) await env.mgr.portfolio.link(p.id, { portfolioId: portfolio.id, objectiveIds: [objective.id] });
  await env.mgr.governance.risks.create(a.id, { kind: 'risk', title: 'Critique', probability: 5, impact: 5 });
  await env.mgr.governance.risks.create(b.id, { kind: 'risk', title: 'Mineur', probability: 1, impact: 1 });
  await env.mgr.governance.decisions.create(a.id, { subject: 'À trancher' });
  await env.mgr.planning.service.createMilestone(a.id, { name: 'Jalon A', mode: 'manual', date: '2026-02-01' });
  const { kpis } = await env.usr.portfolio.overview({ portfolioId: portfolio.id });
  assert.deepEqual(kpis.budget.EUR, { planned: 400_000, committed: 370_000, spent: 150_000, remaining: 250_000, variance: 30_000 });
  assert.deepEqual([kpis.total, kpis.progress.weighted, kpis.criticalRisks, kpis.pendingDecisions, kpis.strategicValue], [2, 75, 1, 1, 16]);
  assert.equal(kpis.milestones.total, 1);
});

test('visibilité : un projet réservé aux gestionnaires n’apparaît pas dans les agrégats de l’Utilisateur', async () => {
  const env = await portfolioEnv();
  const { portfolio } = await base(env);
  const visible = await env.mk({ budget: { planned: money(1_000), committed: money(0), spent: money(0) } });
  const secret = await env.mk({
    code: 'PRJ-2026-002',
    visibility: 'managers',
    budget: { planned: money(9_000), committed: money(0), spent: money(0) },
  });
  for (const p of [visible, secret]) await env.mgr.portfolio.link(p.id, { portfolioId: portfolio.id });
  assert.equal((await env.mgr.portfolio.overview({})).kpis.budget.EUR.planned, 10_000);
  const user = await env.usr.portfolio.overview({});
  assert.equal(user.kpis.budget.EUR.planned, 1_000);
  assert.deepEqual(
    user.rows.map((r) => r.project.id),
    [visible.id],
  );
  assert.equal((await env.usr.portfolio.listPortfolios())[0].projectCount, 1, 'compteur limité aux projets visibles');
});

test('filtres et regroupements : critères cumulés, unlinked, regroupement par dimension', async () => {
  const env = await portfolioEnv();
  const { portfolio, direction } = await base(env);
  const a = await env.mk({ name: 'Refonte portail', status: 'in_progress' });
  const b = await env.mk({ code: 'PRJ-2026-002', name: 'Migration', status: 'at_risk' });
  await env.mk({ code: 'PRJ-2026-003', name: 'Libre' });
  await env.mgr.portfolio.link(a.id, { portfolioId: portfolio.id, directionId: direction.id });
  await env.mgr.portfolio.link(b.id, { portfolioId: portfolio.id });
  const names = async (criteria) => (await env.mgr.portfolio.overview(criteria)).rows.map((r) => r.project.name).sort();
  assert.deepEqual(await names({ portfolioId: portfolio.id }), ['Migration', 'Refonte portail']);
  assert.deepEqual(await names({ portfolioId: portfolio.id, statuses: ['at_risk'] }), ['Migration']);
  assert.deepEqual(await names({ directionId: direction.id }), ['Refonte portail']);
  assert.deepEqual(await names({ unlinked: true }), ['Libre']);
  assert.deepEqual(await names({ text: 'MIGRATION' }), ['Migration']);
  await assert.rejects(env.mgr.portfolio.overview({ statuses: ['zombie'] }), rejects('E_VALIDATION'));
  const groups = await env.mgr.portfolio.groups({}, 'direction');
  assert.deepEqual(
    groups.map((g) => [g.label, g.rows.length, g.kpis.total]),
    [
      ['DSI', 1, 1],
      ['Sans direction', 2, 2],
    ],
  );
});

test('priorisation : classement, poids paramétrables (Gestionnaire), scores de l’entrée', async () => {
  const env = await portfolioEnv();
  const { portfolio } = await base(env);
  const hi = await env.mk({ name: 'Prioritaire' });
  const lo = await env.mk({ code: 'PRJ-2026-002', name: 'Secondaire' });
  await env.mgr.portfolio.link(hi.id, { portfolioId: portfolio.id, scores: { value: 5, complexity: 1, urgency: 5 } });
  await env.mgr.portfolio.link(lo.id, { portfolioId: portfolio.id, scores: { value: 1, complexity: 5, urgency: 1 } });
  const ranking = await env.usr.portfolio.ranking({});
  assert.deepEqual(
    ranking.map((r) => [r.name, r.rank]),
    [
      ['Prioritaire', 1],
      ['Secondaire', 2],
    ],
  );
  await assert.rejects(
    env.usr.portfolio.saveScoring({ value: 100, complexity: 0, risk: 0, budget: 0, urgency: 0 }),
    rejects('E_FORBIDDEN'),
  );
  await assert.rejects(
    env.mgr.portfolio.saveScoring({ value: 50, complexity: 0, risk: 0, budget: 0, urgency: 0 }),
    rejects('E_VALIDATION'),
  );
  await env.mgr.portfolio.saveScoring({ value: 100, complexity: 0, risk: 0, budget: 0, urgency: 0 });
  assert.deepEqual(await env.usr.portfolio.getScoring(), { value: 100, complexity: 0, risk: 0, budget: 0, urgency: 0 });
  assert.equal((await env.usr.portfolio.ranking({}))[0].total, 100);
  await env.mgr.portfolio.setScores(lo.id, { value: 5, complexity: 1, urgency: 5 });
  assert.equal((await env.usr.portfolio.ranking({}))[1].total, 100);
  assert.ok(env.sharedAudit().some((e) => e.action === 'scoring.update'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'portfolio.score'));
});

test('filtres enregistrables : personnels ou partagés, suppression par leur auteur', async () => {
  const env = await portfolioEnv();
  const mine = await env.mgr.portfolio.saveView({
    name: 'Critiques',
    kind: 'portfolio',
    criteria: { riskLevels: ['critical'] },
    shared: false,
  });
  const shared = await env.adm.portfolio.saveView({
    name: 'Projets en risque',
    kind: 'portfolio',
    criteria: { statuses: ['at_risk'] },
    shared: true,
  });
  assert.deepEqual((await env.mgr.portfolio.listViews('portfolio')).map((v) => v.name).sort(), ['Critiques', 'Projets en risque']);
  assert.deepEqual(
    (await env.adm.portfolio.listViews('portfolio')).map((v) => v.name),
    ['Projets en risque'],
    'une vue personnelle reste privée',
  );
  assert.deepEqual(
    (await env.usr.portfolio.listViews('portfolio')).map((v) => v.name),
    ['Projets en risque'],
    'les vues partagées sont lisibles par tous',
  );
  await assert.rejects(
    env.mgr.portfolio.saveView({ name: 'X', kind: 'portfolio', criteria: { statuses: ['zombie'] } }),
    rejects('E_VALIDATION'),
  );
  await assert.rejects(env.usr.portfolio.saveView({ name: 'X', kind: 'portfolio', criteria: {} }), rejects('E_FORBIDDEN'));
  await assert.rejects(env.mgr.portfolio.deleteView(shared.id), rejects('E_FORBIDDEN'), 'ni auteur ni administrateur');
  await env.adm.portfolio.deleteView(shared.id);
  await env.mgr.portfolio.deleteView(mine.id);
  assert.equal(env.disk('portfolio.json').savedViews.length, 0);
  assert.ok(env.sharedAudit().some((e) => e.action === 'view.save'));
});

test('situations figées et comparaison entre périodes', async () => {
  const env = await portfolioEnv();
  const a = await env.mk({ progress: 20 });
  const before = await env.mgr.portfolio.captureSnapshot({ label: 'T1 2026' });
  await assert.rejects(env.usr.portfolio.captureSnapshot({ label: 'X' }), rejects('E_FORBIDDEN'));
  await assert.rejects(env.mgr.portfolio.captureSnapshot({ label: '' }), rejects('E_VALIDATION'));
  await env.mk({ code: 'PRJ-2026-002', progress: 80 });
  await env.as('manager').service.update(a.id, { progress: 60 });
  const cmp = await env.usr.portfolio.compare(before.id, 'now');
  const row = (id) => cmp.rows.find((r) => r.id === id);
  assert.deepEqual([row('total').before, row('total').after, row('total').delta], [1, 2, 1]);
  assert.deepEqual([row('weightedProgress').before, row('weightedProgress').after], [20, 70]);
  assert.equal(cmp.from.label, 'T1 2026');
  assert.equal((await env.usr.portfolio.listSnapshots()).length, 1);
  const second = await env.mgr.portfolio.captureSnapshot({ label: 'T2 2026' });
  assert.equal((await env.usr.portfolio.compare(before.id, second.id)).to.label, 'T2 2026');
  await assert.rejects(env.usr.portfolio.compare('snp_X', 'now'), rejects('E_NOT_FOUND'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'snapshot.create'));
});

test('rapports : génération pour chaque type, filtres respectés, journalisée', async () => {
  const env = await portfolioEnv();
  const { portfolio } = await base(env);
  const a = await env.mk({ name: 'Dans le portefeuille' });
  await env.mk({ code: 'PRJ-2026-002', name: 'Hors portefeuille' });
  await env.mgr.portfolio.link(a.id, { portfolioId: portfolio.id });
  await env.mgr.governance.risks.create(a.id, { kind: 'risk', title: 'Risque dans le périmètre', probability: 4, impact: 4 });
  for (const type of ['progress', 'risks', 'budget', 'decisions']) {
    const report = await env.usr.reports.generate(type, { portfolioId: portfolio.id });
    assert.equal(report.type, type);
    assert.equal(report.scopeLabel, 'Transformation');
    assert.ok(report.tables[0].columns.length);
  }
  const progress = await env.usr.reports.generate('progress', { portfolioId: portfolio.id });
  assert.deepEqual(
    progress.tables[0].rows.map((r) => r.name),
    ['Dans le portefeuille'],
  );
  const all = await env.usr.reports.generate('progress', {});
  assert.equal(all.tables[0].rows.length, 2);
  assert.equal((await env.usr.reports.generate('risks', {})).tables[0].rows[0].title, 'Risque dans le périmètre');
  await assert.rejects(env.usr.reports.generate('inconnu', {}), rejects('E_VALIDATION'));
  assert.ok(env.sharedAudit().filter((e) => e.action === 'report.generate').length >= 5);
});

test('exports CSV, JSON et PDF : contenu, nom de fichier, journalisation (format, rapport, filtres, lignes)', async () => {
  const env = await portfolioEnv();
  const { portfolio } = await base(env);
  const a = await env.mk({ name: 'Refonte portail' });
  await env.mgr.portfolio.link(a.id, { portfolioId: portfolio.id });
  const csv = await env.usr.exports.exportReport('progress', 'csv', { portfolioId: portfolio.id });
  assert.match(csv.filename, /^rapport-progress-transformation-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(csv.mime, 'text/csv;charset=utf-8');
  assert.match(csv.text, /Refonte portail/);
  assert.equal(csv.count, 1);
  const json = await env.usr.exports.exportReport('risks', 'json', {});
  assert.equal(JSON.parse(json.text).report.type, 'risks');
  const pdf = await env.usr.exports.exportReport('budget', 'pdf', {});
  assert.ok(pdf.bytes instanceof Uint8Array && new TextDecoder('latin1').decode(pdf.bytes).startsWith('%PDF-'));
  assert.equal(pdf.mime, 'application/pdf');
  await assert.rejects(env.usr.exports.exportReport('progress', 'xml', {}), rejects('E_VALIDATION'));
  const logged = env.sharedAudit().filter((e) => e.action === 'report.export');
  assert.deepEqual(
    logged.map((e) => [e.newValue.format, e.newValue.report]),
    [
      ['csv', 'progress'],
      ['json', 'risks'],
      ['pdf', 'budget'],
    ],
  );
  assert.deepEqual([logged[0].newValue.rows, logged[0].newValue.filters.portfolioId], [1, portfolio.id]);
  assert.ok(
    logged.every((e) => e.newValue.profile === 'user'),
    'le profil est journalisé (l’Utilisateur n’a pas de compte)',
  );
});

test('hors ligne : écritures mises en file puis rejouées, lectures depuis la copie locale', async () => {
  const env = await portfolioEnv();
  await env.mk();
  env.mockFs.setPermission(env.root, 'prompt');
  const created = await env.mgr.portfolio.createPortfolioWithStatus({ name: 'Hors ligne' });
  assert.equal(created.status, 'queued');
  assert.equal((await env.usr.portfolio.listPortfolios()).length, 1, 'visible localement');
  assert.equal((await env.usr.portfolio.overview({})).kpis.total, 1, 'consolidation depuis la copie locale');
  assert.ok((await env.usr.exports.exportReport('progress', 'csv', {})).text.length > 10, 'export possible hors ligne');
  assert.equal(env.disk('portfolio.json').portfolios.length, 0);
  env.mockFs.setPermission(env.root, 'granted');
  await env.engine.flush();
  assert.equal(env.disk('portfolio.json').portfolios[0].name, 'Hors ligne');
});
