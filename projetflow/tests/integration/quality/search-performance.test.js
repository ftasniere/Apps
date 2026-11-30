import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integrationEnv } from '../../helpers/integration-env.js';
import { createEmptyEnvelope, sealEnvelope } from '../../../src/data/envelope.js';

/**
 * Budgets de performance de la recherche globale sur 20 000 objets (médiane de 3 mesures) : première recherche (texte normalisé à
 * construire) puis recherches suivantes (cache par enregistrement). Placés entre le pire cas sain mesuré et un seuil perceptible.
 */
const BUDGET = { cold: 1000, warm: 500, bell: 500 };
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

test('recherche globale sur 20 000 objets : première recherche et recherches suivantes sous les budgets', async () => {
  const env = await integrationEnv();
  const pid = env.project.id;
  const at = '2026-03-01T00:00:00.000Z';
  const seed = async (domain, extra) =>
    env.mockFs.setFile(
      env.root,
      `${domain}.json`,
      JSON.stringify(await sealEnvelope({ ...createEmptyEnvelope(domain), ...extra }, { now: Date.now(), updatedBy: 'usr_SEED' })),
    );
  const n = (count, make) => Array.from({ length: count }, (_, i) => make(i));
  await seed('tasks', {
    tasks: n(8000, (i) => ({
      id: `tsk_${i}`,
      projectId: pid,
      kind: 'task',
      name: `Tâche ${i} ${i % 50 === 0 ? 'fournisseur' : 'standard'}`,
      description: `Description de la tâche numéro ${i}`,
      status: 'todo',
      labels: [],
    })),
    milestones: [],
  });
  await seed('risks', {
    risks: n(2000, (i) => ({
      id: `rsk_${i}`,
      projectId: pid,
      kind: 'risk',
      title: `Risque ${i}`,
      description: `Risque fournisseur ${i}`,
      status: 'open',
      createdAt: at,
    })),
  });
  await seed('decisions', {
    decisions: n(2000, (i) => ({
      id: `dec_${i}`,
      projectId: pid,
      subject: `Décision ${i}`,
      context: 'Contexte',
      status: 'pending',
      createdAt: at,
    })),
    changeRequests: [],
    meetings: [],
    alertAcks: [],
  });
  await seed('documents', {
    documents: n(4000, (i) => ({
      id: `doc_${i}`,
      projectId: pid,
      title: `Document ${i}`,
      status: 'draft',
      type: 'other',
      confidentiality: 'internal',
      description: 'Description',
      indexedText: `Texte indexé ${i} ${'mot '.repeat(40)}`,
      tags: [],
      keywords: [],
      linkedEntities: [],
      updatedAt: at,
      versions: [],
      reviews: [],
      audit: [],
    })),
    templates: [],
    documentSettings: [],
  });
  await seed('communication', {
    communications: n(2000, (i) => ({
      id: `com_${i}`,
      projectId: pid,
      title: `Communication ${i}`,
      status: 'draft',
      content: 'Contenu du message',
      createdAt: at,
      linkedEntities: [],
    })),
    messageTemplates: [],
    communicationSettings: [],
  });
  await seed('methodology', {
    cards: n(2000, (i) => ({
      id: `mth_${i}`,
      code: `FM-${i}`,
      title: `Fiche ${i}`,
      status: 'published',
      isLatest: true,
      phase: 'planning',
      category: 'risks',
      type: 'method',
      keywords: ['projet'],
      tags: [],
      objectives: ['Objectif'],
      steps: [],
      longDescription: [{ type: 'paragraph', text: 'Contenu de la fiche' }],
      updatedAt: at,
    })),
    settings: [],
  });
  await env.engine.refresh();

  const timed = async (fn) => {
    const t = performance.now();
    await fn();
    return performance.now() - t;
  };
  const cold = await timed(async () => assert.ok((await env.adm.search.search('fournisseur')).total > 100));
  const warm = median([
    await timed(() => env.adm.search.search('fournisseur')),
    await timed(() => env.adm.search.search('standard')),
    await timed(() => env.adm.search.search('mot')),
  ]);
  console.log(
    `# PERF recherche 20000 objets : première ${Math.round(cold)} ms (budget ${BUDGET.cold}), suivantes ${Math.round(warm)} ms (budget ${BUDGET.warm})`,
  );
  assert.ok(cold < BUDGET.cold, `première recherche : ${Math.round(cold)} ms`);
  assert.ok(warm < BUDGET.warm, `recherches suivantes : ${Math.round(warm)} ms`);
  const bell = median([
    await timed(() => env.adm.notifications.unreadCount()),
    await timed(() => env.adm.notifications.unreadCount()),
    await timed(() => env.adm.notifications.unreadCount()),
  ]);
  console.log(`# PERF compteur de notifications 20000 objets : ${Math.round(bell)} ms (budget ${BUDGET.bell})`);
  assert.ok(bell < BUDGET.bell, `compteur de notifications : ${Math.round(bell)} ms`);
});
