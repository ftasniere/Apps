import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchCards, paginate } from '../../../src/modules/methodology/methodology-search.js';
import { methodologyEnv } from '../../helpers/methodology-env.js';

/** Budgets de performance de la boîte à outils (médiane de 3 mesures) : recherche plein texte sur 5 000 fiches, liste paginée, recommandations. */
const BUDGET = { search5000: 100, list5000: 400 };
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const timedMedian = async (fn, runs = 3) => {
  const samples = [];
  for (let i = 0; i < runs; i += 1) {
    const t = performance.now();
    await fn();
    samples.push(performance.now() - t);
  }
  return median(samples);
};
const PHASES = ['framing', 'launch', 'planning', 'execution', 'monitoring', 'closure', 'improvement'];
const fake = (i) => ({
  id: `mth_${i}`,
  code: `FM-${i}`,
  title: `Fiche ${i} ${i % 7 === 0 ? 'registre des risques' : 'plan de projet'}`,
  shortDescription: `Description courte de la fiche ${i}`,
  status: 'published',
  isLatest: true,
  version: '1.0',
  phase: PHASES[i % PHASES.length],
  relatedPhases: [],
  category: i % 2 ? 'risks' : 'planning',
  type: 'method',
  keywords: [`mot${i % 50}`, 'projet'],
  tags: [`tag${i % 20}`],
  objectives: ['Objectif'],
  steps: [{ id: 's1', title: 'Étape', description: 'Description de l’étape' }],
  longDescription: [{ type: 'paragraph', text: 'Un contenu assez long pour l’indexation plein texte. '.repeat(5) }],
  updatedAt: '2026-03-01T00:00:00.000Z',
  usageStats: { tasks: i % 5 },
});

test('recherche plein texte, filtres et pagination sur 5 000 fiches', async () => {
  const cards = Array.from({ length: 5000 }, (_, i) => fake(i));
  const search = await timedMedian(() => {
    const r = searchCards(cards, { text: 'registre ET risques', filters: { phases: ['framing', 'launch'] } });
    assert.ok(r.total > 0);
    paginate(r.items, { page: 1, size: 20 });
  });
  assert.ok(search < BUDGET.search5000, `recherche : ${Math.round(search)} ms (budget ${BUDGET.search5000})`);
  console.log(`# PERF recherche 5000 fiches : ${Math.round(search)} ms (budget ${BUDGET.search5000})`);
});

test('liste paginée par le service sur 5 000 fiches', async () => {
  const env = await methodologyEnv();
  const base = env.disk('methodology.json');
  const { sealEnvelope } = await import('../../../src/data/envelope.js');
  env.mockFs.setFile(
    env.root,
    'methodology.json',
    JSON.stringify(
      await sealEnvelope({ ...base, cards: Array.from({ length: 5000 }, (_, i) => fake(i)) }, { now: Date.now(), updatedBy: 'usr_SEED' }),
    ),
  );
  await env.engine.refresh();
  const list = await timedMedian(async () => {
    const r = await env.mmgr.cards.list({ text: 'risques', sort: 'relevance' }, { page: 1, size: 20 });
    assert.equal(r.items.length, 20);
  });
  assert.ok(list < BUDGET.list5000, `liste : ${Math.round(list)} ms (budget ${BUDGET.list5000})`);
  console.log(`# PERF liste 5000 fiches : ${Math.round(list)} ms (budget ${BUDGET.list5000})`);
});
