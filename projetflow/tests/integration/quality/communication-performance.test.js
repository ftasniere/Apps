import { test } from 'node:test';
import assert from 'node:assert/strict';
import { communicationEnv } from '../../helpers/communication-env.js';
import { createEmptyEnvelope, sealEnvelope } from '../../../src/data/envelope.js';
import { buildMatrix, coverage, fingerprintOf, occurrences } from '../../../src/modules/communication/communication-model.js';
import { newCommunicationRecord } from '../../../src/modules/communication/communication-service.js';

/**
 * Budgets de performance du module Communication (médiane de 3 mesures, volumes réalistes hauts).
 * Chaque budget se place entre le pire cas sain mesuré et un seuil de régression perceptible (une action ne doit pas se sentir lente).
 */
const BUDGET = { search5000: 400, coverage: 250, matrix2000: 40, indicators5000: 250, recurrence: 200, fingerprint1000: 300 };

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
const seed = async (env, domain, extra) =>
  env.mockFs.setFile(
    env.root,
    `${domain === 'communication-plan' ? 'communication-plan' : domain}.json`,
    JSON.stringify(await sealEnvelope({ ...createEmptyEnvelope(domain), ...extra }, { now: Date.now(), updatedBy: 'usr_SEED' })),
  );

async function bigEnv() {
  const env = await communicationEnv();
  const now = '2026-03-01T09:00:00.000Z';
  const types = ['announcement', 'minutes', 'info_note', 'decision', 'alert', 'invitation', 'progress_report', 'newsletter'];
  const statuses = ['draft', 'in_review', 'validated', 'scheduled', 'sent'];
  const stakeholders = Array.from({ length: 2000 }, (_, i) => ({
    id: `stk_${i}`,
    projectId: env.project.id,
    name: `Partie prenante ${i}`,
    role: 'Rôle',
    organization: 'Organisation',
    influence: (i % 5) + 1,
    interest: ((i * 3) % 5) + 1,
    supportLevel: 'neutral',
    preferredChannel: 'email',
    communicationFrequency: 'monthly',
    contactReference: `p${i}@exemple.test`,
    confidential: false,
    interactions: [],
    deletedAt: null,
    audit: [],
    createdAt: now,
    updatedAt: now,
  }));
  const communications = Array.from({ length: 5000 }, (_, i) => ({
    ...newCommunicationRecord(
      {
        projectId: env.project.id,
        type: types[i % types.length],
        title: `Communication ${i} avancement du lot ${i % 40}`,
        audience: 'sponsor',
        channel: 'email',
        content: `Message numéro ${i} sur le chantier ${i % 97}. `.repeat(8),
        stakeholders: [`stk_${i % 2000}`],
        scheduledAt: `2026-0${(i % 9) + 1}-15T09:00:00Z`,
      },
      { id: `com_${i}`, now, actorId: 'usr_SEED' },
    ),
    status: statuses[i % statuses.length],
    sentAt: i % statuses.length === 4 ? `2026-02-${String((i % 27) + 1).padStart(2, '0')}T09:00:00Z` : null,
  }));
  await seed(env, 'stakeholders', { stakeholders });
  await seed(env, 'communication', { communications });
  await env.engine.refresh();
  return { env, stakeholders, communications };
}

test('P1 : recherche et filtres sur 5 000 communications (service complet, droits et projets visibles compris)', async () => {
  const { env } = await bigEnv();
  const ms = await timedMedian(async () => {
    const found = await env.usr.communications.list(
      { text: 'AVANCEMENT lot 7', filters: { statuses: ['sent'], types: ['newsletter', 'minutes'] } },
      { page: 1, size: 20 },
    );
    assert.ok(found.total > 0);
  });
  console.log(`PERF communications recherche 5000 : ${Math.round(ms)} ms (budget ${BUDGET.search5000})`);
  assert.ok(ms < BUDGET.search5000, `${Math.round(ms)} ms ≥ ${BUDGET.search5000} ms`);
  const all = await env.usr.communications.list({}, { page: 1, size: 20 });
  assert.equal(all.total, 5000, 'aucune communication archivée : toutes sont listées');
});

test('P2 : indicateurs, couverture et matrice avec 2 000 parties prenantes', async () => {
  const { env, stakeholders, communications } = await bigEnv();
  const indicators = await timedMedian(() => env.usr.communications.indicators(env.project.id));
  const cover = await timedMedian(() => env.usr.communications.coverage(env.project.id));
  const matrix = await timedMedian(async () => buildMatrix(stakeholders));
  console.log(`PERF indicateurs ${Math.round(indicators)} ms · couverture ${Math.round(cover)} ms · matrice ${Math.round(matrix)} ms`);
  assert.ok(indicators < BUDGET.indicators5000, `indicateurs ${Math.round(indicators)} ms`);
  assert.ok(cover < BUDGET.coverage, `couverture ${Math.round(cover)} ms`);
  assert.ok(matrix < BUDGET.matrix2000, `matrice ${Math.round(matrix)} ms`);
  const computed = coverage(stakeholders, communications, '2026-03-05');
  assert.equal(computed.total, 2000);
  assert.ok(computed.rate >= 0 && computed.rate <= 100);
  assert.equal(buildMatrix(stakeholders).cells.length, 25);
});

test('P3 : récurrence bornée et empreintes (validation) restent rapides', async () => {
  const rec = await timedMedian(async () => {
    for (let i = 0; i < 500; i += 1)
      occurrences({ scheduledAt: '2020-01-31T09:00:00Z', recurrence: { frequency: 'monthly' } }, '2020-01-01', '2035-01-01');
  });
  const fp = await timedMedian(async () => {
    for (let i = 0; i < 1000; i += 1)
      await fingerprintOf({
        id: `com_${i}`,
        type: 'info_note',
        title: 'T',
        audience: 'sponsor',
        channel: 'email',
        content: 'x'.repeat(2000),
        stakeholders: ['a', 'b'],
      });
  });
  console.log(`PERF récurrence ×500 ${Math.round(rec)} ms · empreintes ×1000 ${Math.round(fp)} ms`);
  assert.ok(rec < BUDGET.recurrence, `récurrence ${Math.round(rec)} ms`);
  assert.ok(fp < BUDGET.fingerprint1000, `empreintes ${Math.round(fp)} ms`);
});
