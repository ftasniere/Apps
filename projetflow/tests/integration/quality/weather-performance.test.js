import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherEnv } from '../../helpers/weather-env.js';
import { readZip, slideNumbers } from '../../helpers/zip-reader.js';
import { DEFAULT_PRESENTATION_TEMPLATE, buildDeck } from '../../../src/modules/reports/pptx-deck.js';
import { computeIndicators } from '../../../src/modules/weather/weather-kpis.js';
import { evaluateDimension } from '../../../src/modules/weather/weather-rules.js';
import { DIMENSIONS } from '../../../src/modules/weather/weather-model.js';

/**
 * Budgets de performance de la météo et de la génération PowerPoint (médiane de 3 mesures).
 * Chaque budget se place entre le pire cas sain mesuré et un seuil de régression perceptible.
 */
const BUDGET = { indicators5000: 50, deckBuild: 30, generateDefault: 400, generate40Slides: 1000, evaluate: 150 };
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

const bigData = () => ({
  project: {
    plannedStart: '2026-01-01',
    plannedEnd: '2026-12-31',
    progress: 40,
    budget: { planned: { amountMinor: 1_000_000 }, spent: { amountMinor: 400_000 } },
  },
  tasks: Array.from({ length: 5000 }, (_, i) => ({
    kind: 'task',
    end: i % 3 ? '2026-09-01' : '2026-02-01',
    progress: i % 5 === 0 ? 100 : 20,
    assigneeId: `res_${i % 40}`,
    durationDays: 3,
  })),
  milestones: Array.from({ length: 200 }, (_, i) => ({ id: `m${i}`, name: `Jalon ${i}`, date: `2026-0${(i % 9) + 1}-15` })),
  risks: Array.from({ length: 1000 }, (_, i) => ({
    id: `r${i}`,
    title: `Risque ${i}`,
    criticality: (i % 25) + 1,
    status: 'open',
    actions: [{ title: 'A', dueDate: '2026-02-01', status: 'todo' }],
  })),
  decisions: Array.from({ length: 500 }, (_, i) => ({ status: i % 2 ? 'pending' : 'approved', createdAt: '2026-01-15T00:00:00Z' })),
  meetingActions: [],
  stakeholders: Array.from({ length: 1000 }, (_, i) => ({
    influence: (i % 5) + 1,
    interest: (i % 4) + 1,
    supportLevel: i % 7 ? 'neutral' : 'opponent',
  })),
  communication: { late: 1, awaitingValidation: 0, coverage: 70 },
});

test('W1 : indicateurs et statuts par dimension sur 5 000 tâches, 1 000 risques et 1 000 parties prenantes', async () => {
  const data = bigData();
  const ms = await timedMedian(async () => {
    const indicators = computeIndicators(data, { today: '2026-07-02' });
    for (const d of DIMENSIONS) evaluateDimension(d.code, indicators);
  });
  console.log(`PERF indicateurs 5000 tâches : ${Math.round(ms)} ms (budget ${BUDGET.indicators5000})`);
  assert.ok(ms < BUDGET.indicators5000, `${Math.round(ms)} ms ≥ ${BUDGET.indicators5000} ms`);
  const indicators = computeIndicators(data, { today: '2026-07-02' });
  assert.equal(indicators.risks.top.length, 5, 'les 1 000 risques sont résumés');
});

async function weatherForPerf(env) {
  const e = await env.wmgr.weather.evaluate(env.project.id);
  const dimensions = e.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' }));
  const w = await env.wmgr.weather.create(
    env.winput({
      dimensions,
      decisionsRequested: Array.from({ length: 20 }, (_, i) => ({
        text: `Décision demandée numéro ${i} avec un libellé assez long pour occuper la ligne du tableau`,
      })),
      nextSteps: Array.from({ length: 20 }, (_, i) => ({ text: `Étape ${i}` })),
    }),
  );
  return env.wmgr.weather.validate(w.id);
}

test('W2 : construction des diapositives, évaluation et génération du .pptx standard (10 diapositives, tableaux pleins)', async () => {
  const env = await weatherEnv();
  const w = await weatherForPerf(env);
  const evaluate = await timedMedian(() => env.wmgr.weather.evaluate(env.project.id));
  const data = {
    project: { name: 'Projet', code: 'P', sponsor: 'S', manager: 'M' },
    weather: w,
    date: '2026-04-02',
    author: 'A',
    version: 'V1',
    organisation: {},
    owners: {},
    attention: [],
    actions: Array.from({ length: 30 }, (_, i) => ({ title: `Action ${i}`, owner: 'X', dueDate: '2026-03-01' })),
    documents: Array.from({ length: 30 }, (_, i) => ({ title: `Doc ${i}`, version: '1.0', status: 'Publié' })),
  };
  const build = await timedMedian(async () => buildDeck(DEFAULT_PRESENTATION_TEMPLATE, data));
  const generate = await timedMedian(() =>
    env.wmgr.presentations.generate({ projectId: env.project.id, weatherId: w.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id }),
  );
  console.log(
    `PERF météo : évaluation ${Math.round(evaluate)} ms · diapositives ${Math.round(build)} ms · génération ${Math.round(generate)} ms`,
  );
  assert.ok(evaluate < BUDGET.evaluate, `évaluation ${Math.round(evaluate)} ms`);
  assert.ok(build < BUDGET.deckBuild, `construction ${Math.round(build)} ms`);
  assert.ok(generate < BUDGET.generateDefault, `génération ${Math.round(generate)} ms`);
});

test('W3 : génération d’un modèle de 40 diapositives de 20 blocs', async () => {
  const env = await weatherEnv();
  const w = await weatherForPerf(env);
  const slides = Array.from({ length: 40 }, (_, s) => ({
    id: `s${s}`,
    type: 'custom',
    title: `Diapositive ${s}`,
    enabled: true,
    blocks: Array.from({ length: 20 }, (_, b) => ({
      id: `b${b}`,
      type: b % 2 ? 'text' : 'field',
      ...(b % 2 ? { text: `Bloc ${b} du projet {{project.name}}` } : { field: 'indicator.progress' }),
      x: 0.6,
      y: 1.4 + (b % 10) * 0.5,
      w: 5,
      h: 0.4,
    })),
  }));
  const template = await env.wmgr.templates.create({ name: 'Volumineux', slides });
  let out;
  const ms = await timedMedian(async () => {
    out = await env.wmgr.presentations.generate({ projectId: env.project.id, weatherId: w.id, templateId: template.id });
  });
  console.log(
    `PERF génération 40 diapositives × 20 blocs : ${Math.round(ms)} ms (budget ${BUDGET.generate40Slides}), ${Math.round(out.bytes.length / 1024)} Ko`,
  );
  assert.ok(ms < BUDGET.generate40Slides, `${Math.round(ms)} ms ≥ ${BUDGET.generate40Slides} ms`);
  assert.equal(slideNumbers(readZip(out.bytes)).length, 40);
});
