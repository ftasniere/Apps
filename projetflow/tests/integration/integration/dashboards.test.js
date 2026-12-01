/** Tableaux de bord projet et portefeuille : sections des autres modules, droits, modules absents, cohérence avec les sources. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integrationEnv } from '../../helpers/integration-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { publishedCard } from '../../helpers/methodology-env.js';
import { sealEnvelope } from '../../../src/data/envelope.js';
import { createProjectDashboardService } from '../../../src/modules/dashboard/project-dashboard-service.js';

const patchFile = async (env, file, change) => {
  const data = env.disk(file);
  change(data);
  env.mockFs.setFile(env.root, file, JSON.stringify(await sealEnvelope(data, { now: Date.now(), updatedBy: 'usr_X' })));
  await env.engine.refresh();
};
async function weatherFor(env, projectId, { start = '2026-02-01', end = '2026-02-28', red = false } = {}) {
  const w = env.w('manager', 'usr_MANAGER').weather;
  const evaluated = await w.evaluate(projectId);
  const dims = evaluated.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' }));
  const dimensions = red && dims.length ? dims.map((d, i) => (i === 0 ? { ...d, status: 'red' } : d)) : dims;
  const created = await w.create({
    projectId,
    period: { start, end, label: `Période ${end}` },
    dimensions,
    keyMessage: 'Message clé',
    decisionsRequested: [{ text: 'Décider' }],
    nextSteps: [{ text: 'Étape' }],
  });
  return w.validate(created.id);
}
async function busy() {
  const env = await integrationEnv();
  const mgr = env.mgr;
  const comm = env.comm('manager', 'usr_MANAGER');
  const world = await env.world();
  await mgr.governance.risks.update(env.project.id, world.risk.id, { probability: 5, impact: 5 });
  const wx = await weatherFor(env, env.project.id, { red: true });
  await mgr.documents.reviews.requestReview(world.doc.id, { reviewerIds: [env.manager.id], validatorId: env.sponsor.id });
  await env.adm.documents.reviews.respond(world.doc.id, { decision: 'accepted', reviewerId: env.manager.id });
  await patchFile(
    env,
    'decisions.json',
    (d) => (d.decisions.find((x) => x.id === world.decision.id).createdAt = '2025-12-01T00:00:00.000Z'),
  );
  await comm.communications.submit(world.comm.id);
  await env.adm.communications.validate(world.comm.id, { decision: 'approved', comment: 'ok' });
  await comm.communications.schedule(world.comm.id, { scheduledAt: '2026-01-10T09:00:00Z' });
  const card = await publishedCard(env, { title: 'Analyse des risques', category: 'risks', phase: 'planning', keywords: ['risque'] });
  return { env, ...world, wx, card };
}

test('projet : météo, documents en attente, communications programmées, réunions, décisions, risques critiques, méthodes', async () => {
  const { env, wx, doc, comm, meeting, decision, risk } = await busy();
  const d = await env.mgr.projectDashboard.forProject(env.project.id);
  assert.deepEqual(d.unavailable, []);
  assert.equal(d.weather.id, wx.id);
  assert.equal(d.weather.globalStatus, 'red');
  assert.equal(d.weather.stale, false);
  assert.deepEqual(
    d.documents.awaiting.map((x) => x.id),
    [doc.id],
  );
  assert.equal(d.documents.awaitingCount, 1);
  assert.deepEqual(
    d.communications.scheduled.map((x) => x.id),
    [comm.id],
  );
  assert.equal(d.communications.lateCount, 1, 'programmée à une date passée');
  assert.deepEqual(
    d.meetings.map((x) => x.id),
    [meeting.id],
  );
  assert.deepEqual(
    d.decisions.items.map((x) => x.id),
    [decision.id],
  );
  assert.ok(d.decisions.items[0].ageDays > 30);
  assert.deepEqual(
    d.risks.items.map((x) => x.id),
    [risk.id],
  );
  assert.equal(d.risks.items[0].criticality, 25);
  assert.equal(d.risks.items[0].route.path, `/projets/${env.project.id}/gouvernance/risques`);
  assert.ok(Array.isArray(d.recommended));
});

test('projet sans météo ni données : sections vides explicites, météo « à mettre à jour » ; module absent ⇒ section omise', async () => {
  const env = await integrationEnv();
  const d = await env.mgr.projectDashboard.forProject(env.project.id);
  assert.deepEqual([d.weather.id, d.weather.stale], [null, true]);
  assert.deepEqual([d.documents.awaitingCount, d.decisions.count, d.risks.count, d.meetings.length], [0, 0, 0, 0]);
  const reduced = createProjectDashboardService({ auth: { assertCan: () => {} }, governance: env.mgr.governance });
  const r = await reduced.forProject(env.project.id);
  assert.deepEqual([r.weather, r.documents, r.communications, r.meetings, r.recommended], [null, null, null, null, null]);
  assert.ok(r.decisions && r.risks);
});

test('projet : météo ancienne signalée ; recommandations méthodologiques de la phase', async () => {
  const env = await integrationEnv();
  await weatherFor(env, env.project.id, { start: '2025-12-01', end: '2025-12-31' });
  assert.equal((await env.mgr.projectDashboard.forProject(env.project.id)).weather.stale, true);
  const card = await publishedCard(env, { title: 'Lancer un projet', phase: 'launch', category: 'governance' });
  await env.madm.taxonomy.saveMap('phaseMapping', { ...(await env.madm.taxonomy.get()).phaseMapping, execution: ['launch'] });
  const d = await env.mgr.projectDashboard.forProject(env.project.id);
  assert.ok(
    d.recommended.some((x) => x.id === card.id),
    'la fiche de la phase mappée est recommandée',
  );
  assert.match(d.recommended.find((x) => x.id === card.id).reason, /Phase/);
  assert.equal(d.recommended.find((x) => x.id === card.id).route.path, `/methodes/${card.id}`);
});

test('une section illisible est signalée sans bloquer les autres', async () => {
  const env = await integrationEnv();
  const broken = { service: { list: async () => Promise.reject(new Error('hors ligne')) } };
  const svc = createProjectDashboardService({ auth: { assertCan: () => {} }, documents: broken, governance: env.mgr.governance });
  const r = await svc.forProject(env.project.id);
  assert.deepEqual(r.unavailable, ['documents']);
  assert.equal(r.documents, null);
  assert.ok(r.decisions && r.risks);
});

test('portefeuille : météo consolidée, projets rouges et orange, risques critiques, décisions, documents et communications en retard', async () => {
  const { env, risk, decision, doc, comm } = await busy();
  const other = (
    await env.mgr.projects.service.create(
      projectInput(env.manager.id, { name: 'Projet B', code: 'PRJ-2026-002', plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }),
    )
  ).project;
  await weatherFor(env, other.id);
  await patchFile(env, 'documents.json', (d) => (d.documents.find((x) => x.id === doc.id).updatedAt = '2026-01-01T00:00:00.000Z'));
  const o = await env.mgr.portfolioDashboard.overview();
  assert.deepEqual(o.unavailable, []);
  assert.equal(o.projectCount, 2);
  assert.equal(o.weather.counts.red, 1);
  assert.equal(o.weather.counts.green + o.weather.counts.amber + o.weather.counts.none >= 1, true);
  assert.equal(o.weather.attention[0].status, 'red');
  assert.equal(o.weather.attention[0].projectId, env.project.id);
  assert.deepEqual(
    o.risks.items.map((x) => x.id),
    [risk.id],
  );
  assert.equal(o.risks.items[0].projectLabel.includes('PRJ-2026-001'), true);
  assert.deepEqual(
    o.decisions.items.map((x) => x.id),
    [decision.id],
  );
  assert.deepEqual(
    o.documents.items.map((x) => x.id),
    [doc.id],
  );
  assert.deepEqual(
    o.communications.items.map((x) => x.id),
    [comm.id],
  );
  // Les filtres de l'écran : un sous-ensemble de projets.
  const only = await env.mgr.portfolioDashboard.overview({ projectIds: [other.id] });
  assert.deepEqual([only.projectCount, only.risks.count, only.decisions.count, only.documents.count], [1, 0, 0, 0]);
});

test('aucune donnée stockée : les tableaux de bord ne modifient aucun fichier', async () => {
  const { env } = await busy();
  const names = env.mockFs.names(env.root).filter((n) => n.endsWith('.json'));
  const before = Object.fromEntries(names.map((n) => [n, env.mockFs.getFileText(env.root, n)]));
  await env.mgr.projectDashboard.forProject(env.project.id);
  await env.mgr.portfolioDashboard.overview();
  for (const n of names) assert.equal(env.mockFs.getFileText(env.root, n), before[n], n);
});

test('droits : un Utilisateur reçoit le tableau de bord de ses projets visibles', async () => {
  const { env } = await busy();
  const d = await env.usr.projectDashboard.forProject(env.project.id);
  assert.ok(d.risks && d.decisions, 'gouvernance lisible par tous les profils');
  const o = await env.usr.portfolioDashboard.overview();
  assert.equal(o.projectCount, 1);
});

test('module désactivé : absent de la recherche, des notifications et des tableaux de bord, sans fausse alerte de lien orphelin', async () => {
  const { env, doc, wx } = await busy();
  await env.mgr.documents.links.link(doc.id, { type: 'risk', id: (await env.mgr.governance.risks.list(env.project.id))[0].id });
  assert.ok((await env.mgr.search.search('charte')).items.some((i) => i.id === doc.id));
  env.disabled.add('documents');
  env.disabled.add('weather');
  assert.equal(
    (await env.mgr.search.search('charte')).items.some((i) => i.id === doc.id),
    false,
  );
  assert.deepEqual((await env.mgr.search.search('charte')).unavailable, [], 'un module désactivé n’est pas un incident');
  const d = await env.mgr.projectDashboard.forProject(env.project.id);
  assert.deepEqual([d.documents, d.weather, d.unavailable], [null, null, []]);
  assert.equal(
    (await env.mgr.notifications.list()).items.some((i) => ['document_validation', 'weather_update'].includes(i.category)),
    false,
  );
  const o = await env.mgr.portfolioDashboard.overview();
  assert.deepEqual([o.documents, o.weather, o.unavailable], [null, null, []]);
  assert.deepEqual(await env.mgr.entityLinks.orphans(), [], 'les liens vers un module désactivé ne sont pas des orphelins');
  assert.ok(wx.id);
});
