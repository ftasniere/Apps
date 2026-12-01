/** Recommandations contextuelles, modèles associés, créations depuis une fiche (tâche, risque, décision, document). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { methodologyEnv, publishedCard } from '../../helpers/methodology-env.js';

const folder = (env, ...names) => names.reduce((dir, n) => env.mockFs.getSubdirectory(dir, n), env.root);
const ids = (r) => r.items.map((i) => i.id);

async function setup() {
  const env = await methodologyEnv();
  const planningCard = await publishedCard(env, { title: 'Plan de projet', phase: 'planning', category: 'planning', keywords: ['plan'] });
  const riskCard = await publishedCard(env, { title: 'Analyse des risques', phase: 'planning', category: 'risks', keywords: ['risque'] });
  const closureCard = await publishedCard(env, {
    title: 'Retour d’expérience',
    phase: 'closure',
    category: 'improvement',
    type: 'lessons_learned',
    keywords: ['bilan'],
  });
  const draft = await env.mmgr.cards.create(env.card({ title: 'Brouillon invisible', phase: 'planning' }));
  return { env, planningCard, riskCard, closureCard, draft };
}

test('par phase du projet : phases mappées, raisons explicites, brouillons jamais proposés', async () => {
  const { env, planningCard, closureCard, draft } = await setup();
  const project = await env.mmgr.projects.service.get(env.project.id);
  await env.madm.taxonomy.saveMap('phaseMapping', { ...(await env.madm.taxonomy.get()).phaseMapping, [project.phase]: ['planning'] });
  const reco = await env.mmgr.recommendations.forProject(env.project.id);
  assert.ok(ids(reco).includes(planningCard.id));
  assert.ok(!ids(reco).includes(closureCard.id));
  assert.ok(!ids(reco).includes(draft.id));
  const item = reco.items.find((i) => i.id === planningCard.id);
  assert.ok(
    item.reasons.some((r) => /Phase « /.test(r) && /règle « /.test(r)),
    item.reasons.join('|'),
  );
});

test('par risque, décision, clôture : règles du contexte et mots-clés du sujet', async () => {
  const { env, riskCard, planningCard, closureCard } = await setup();
  const risk = await env.mmgr.recommendations.forContext('risk', { title: 'Fournisseur défaillant' });
  assert.ok(ids(risk).includes(riskCard.id));
  assert.ok(!ids(risk).includes(planningCard.id));
  const closure = await env.mmgr.recommendations.forContext('closure');
  assert.ok(ids(closure).includes(closureCard.id));
  const decision = await env.mmgr.recommendations.forContext('decision', { title: 'arbitrage budget' });
  assert.ok(!ids(decision).includes(closureCard.id));
  await assert.rejects(env.mmgr.recommendations.forContext('inconnu'), /Contexte de recommandation inconnu/);
});

test('règle désactivée par l’administrateur : plus de recommandation ; documents manquants listés', async () => {
  const { env, riskCard } = await setup();
  const rules = await env.madm.taxonomy.rules();
  await env.madm.taxonomy.saveRules(rules.map((r) => (r.context === 'risk' ? { ...r, enabled: false } : r)));
  const risk = await env.mmgr.recommendations.forContext('risk', { title: 'Fournisseur' });
  assert.ok(!ids(risk).includes(riskCard.id));
  const reco = await env.mmgr.recommendations.forProject(env.project.id);
  assert.ok(Array.isArray(reco.missingDocuments));
});

test('tâche depuis une fiche (et une étape) : créée dans le planning, utilisation comptée et liée, droits respectés', async () => {
  const { env, planningCard } = await setup();
  const task = await env.mmgr.actions.createTask(planningCard.id, env.project.id, { stepId: 'st1' });
  assert.match(task.name, /Plan de projet — Identifier/);
  assert.deepEqual(task.labels, [planningCard.code]);
  const { tasks } = await env.mmgr.planning.service.load(env.project.id);
  assert.ok(tasks.some((t) => t.id === task.id));
  const card = await env.mmgr.cards.get(planningCard.id);
  assert.equal(card.usageStats.tasks, 1);
  assert.equal(card.linkedObjects.at(-1).id, task.id);
  await assert.rejects(env.mmgr.actions.createTask(planningCard.id, env.project.id, { stepId: 'zzz' }), /Étape inconnue/);
  await assert.rejects(env.musr.actions.createTask(planningCard.id, env.project.id), (e) => e.code === 'E_FORBIDDEN');
});

test('risque et décision depuis une fiche : services de gouvernance, compteurs séparés', async () => {
  const { env, riskCard } = await setup();
  const risk = await env.mmgr.actions.createRisk(riskCard.id, env.project.id, { probability: 3, impact: 4 });
  assert.equal(risk.title, 'Analyse des risques');
  const decision = await env.mmgr.actions.createDecision(riskCard.id, env.project.id, { options: ['Accepter', 'Atténuer'] });
  assert.equal(decision.options.length, 2);
  const card = await env.mmgr.cards.get(riskCard.id);
  assert.deepEqual([card.usageStats.risks, card.usageStats.decisions], [1, 1]);
  await assert.rejects(
    env.mmgr.actions.createRisk(riskCard.id, env.project.id, { probability: 99, impact: 1 }),
    (e) => e.code === 'E_VALIDATION',
  );
  assert.equal((await env.mmgr.cards.get(riskCard.id)).usageStats.risks, 1, 'un échec ne compte pas');
});

test('modèles : création, validation (variables fermées, lien http(s)), duplication, suppression logique admin', async () => {
  const { env } = await setup();
  const t = await env.mmgr.templates.create({ name: 'Charte', kind: 'document', body: '# {{projet.nom}}\n\nPar {{projet.chef}}' });
  await assert.rejects(
    env.mmgr.templates.create({ name: 'Mauvais', kind: 'document', body: '{{projet.inconnu}}' }),
    (e) => e.code === 'E_VALIDATION',
  );
  await assert.rejects(env.mmgr.templates.create({ name: 'Lien', kind: 'link', url: 'javascript:alert(1)' }), /http/);
  await env.mmgr.templates.create({ name: 'Liste', kind: 'checklist', items: [{ text: 'Vérifier' }] });
  const copy = await env.mmgr.templates.duplicate(t.id);
  assert.match(copy.name, /\(copie\)/);
  assert.equal((await env.musr.templates.list({ kind: 'checklist' })).length, 1);
  await assert.rejects(env.musr.templates.create({ name: 'x', kind: 'link', url: 'https://a.test' }), (e) => e.code === 'E_FORBIDDEN');
  await assert.rejects(env.mmgr.templates.remove(t.id, 'x'), (e) => e.code === 'E_FORBIDDEN');
  await env.madm.templates.remove(t.id, 'Obsolète');
  assert.equal(
    (await env.mmgr.templates.list()).some((x) => x.id === t.id),
    false,
  );
  assert.ok(env.disk('methodology-templates.json').templates.find((x) => x.id === t.id).deletedAt);
});

test('document depuis un modèle : fichier écrit sans écrasement, fiche document en brouillon, variables remplacées, usage compté', async () => {
  const { env, planningCard } = await setup();
  const t = await env.mmgr.templates.create({
    name: 'Charte',
    kind: 'document',
    documentType: 'charter',
    body: '# {{projet.nom}}\n\nChef : {{projet.chef}}',
  });
  const out = await env.mmgr.templates.createDocument(t.id, { projectId: env.project.id, cardId: planningCard.id });
  assert.equal(out.document.status, 'draft');
  assert.equal(out.document.type, 'charter');
  const text = env.mockFs.getFileText(folder(env, 'documents', 'PRJ-2026-001'), out.file.name);
  assert.match(text, /Refonte du portail interne/);
  const again = await env.mmgr.templates.createDocument(t.id, { projectId: env.project.id });
  assert.notEqual(again.file.path, out.file.path, 'jamais d’écrasement');
  assert.equal((await env.mmgr.cards.get(planningCard.id)).usageStats.documents, 1);
  await assert.rejects(env.musr.templates.createDocument(t.id, { projectId: env.project.id }), (e) => e.code === 'E_FORBIDDEN');
});
