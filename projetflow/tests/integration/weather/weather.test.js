import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherEnv } from '../../helpers/weather-env.js';

const dim = (code, status, justification = '') => ({ code, status, justification });
const status = (weather, code) => weather.dimensions.find((d) => d.code === code).status;

test('évaluation : indicateurs réels du projet, statuts proposés, statut global proposé ; aucune écriture', async () => {
  const env = await weatherEnv();
  const before = env.mockFs.getFileText(env.root, 'projects.json');
  const result = await env.wmgr.weather.evaluate(env.project.id);
  assert.equal(result.indicators.progress.value, 40);
  assert.deepEqual([result.indicators.budget.spentPercent, result.indicators.budget.committedPercent], [40, 60]);
  assert.equal(result.dimensions.length, 9);
  assert.deepEqual(
    result.dimensions.filter((d) => d.computedStatus === null).map((d) => d.code),
    ['scope', 'quality'],
  );
  assert.equal(
    result.global.status,
    result.dimensions.some((d) => d.status === 'red') ? 'red' : result.dimensions.some((d) => d.status === 'amber') ? 'amber' : 'green',
    'le global suit la règle par défaut',
  );
  assert.equal(env.mockFs.getFileText(env.root, 'projects.json'), before, 'le projet n’est pas modifié');
  assert.equal(env.disk('project-weather.json').weathers.length, 0, 'évaluer n’écrit rien');
});

test('création : statuts calculés, justification exigée pour tout non-vert et pour tout écart avec le calcul', async () => {
  const env = await weatherEnv();
  await env.wmgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  const evaluated = await env.wmgr.weather.evaluate(env.project.id);
  const needs = [...evaluated.dimensions.filter((d) => d.computedStatus && d.computedStatus !== 'green')];
  assert.ok(
    needs.some((d) => d.code === 'risks' && d.computedStatus === 'red'),
    'risque critique ⇒ dimension risques rouge',
  );
  await assert.rejects(
    env.wmgr.weather.create(env.winput()),
    (e) => e.code === 'E_VALIDATION' && /justification est obligatoire pour « Risques »/.test(e.message),
    'non vert sans justification',
  );
  const justifications = needs.map((d) => dim(d.code, d.computedStatus, `Motif ${d.code}`));
  const created = await env.wmgr.weather.create(
    env.winput({ dimensions: justifications, summary: 'Point mensuel', keyMessage: 'Un risque critique à traiter' }),
  );
  assert.equal(created.state, 'draft');
  assert.equal(created.globalStatus, 'red');
  assert.equal(created.computedGlobalStatus, 'red');
  assert.equal(status(created, 'risks'), 'red');
  assert.equal(created.dimensions.find((d) => d.code === 'risks').justification, 'Motif risks');
  assert.ok(created.risks.some((r) => r.title === 'Fournisseur défaillant'));
  assert.equal(created.previousWeatherId, null);
  // Écart avec le calcul : passer « risques » au vert alors que le calcul est rouge exige un motif.
  const downgraded = [...justifications.filter((j) => j.code !== 'risks'), dim('risks', 'green')];
  await assert.rejects(
    env.wmgr.weather.create(env.winput({ period: env.period({ start: '2026-04-01', end: '2026-04-30' }), dimensions: downgraded })),
    (e) => e.code === 'E_VALIDATION' && /écart avec le calcul pour « Risques »/.test(e.message),
  );
  const accepted = await env.wmgr.weather.create(
    env.winput({
      period: env.period({ start: '2026-04-01', end: '2026-04-30' }),
      dimensions: [...downgraded.slice(0, -1), dim('risks', 'green', 'Risque traité, en attente de clôture')],
    }),
  );
  assert.equal(status(accepted, 'risks'), 'green', 'écart justifié : accepté');
  assert.equal(accepted.dimensions.find((d) => d.code === 'risks').computedStatus, 'red', 'le calcul reste enregistré à côté du choix');
  assert.ok(env.sharedAudit().some((e) => e.action === 'weather.create'));
});

test('période : obligatoire, ordonnée, unique par projet ; projet inconnu refusé', async () => {
  const env = await weatherEnv();
  const ok = async (extra) => {
    const e = await env.wmgr.weather.evaluate(env.project.id);
    return env.winput({
      dimensions: e.dimensions
        .filter((d) => d.computedStatus && d.computedStatus !== 'green')
        .map((d) => dim(d.code, d.computedStatus, 'Motif')),
      ...extra,
    });
  };
  for (const period of [
    undefined,
    { start: '2026-03-01' },
    { start: '2026-03-31', end: '2026-03-01' },
    { start: '2026-02-30', end: '2026-03-31' },
  ])
    await assert.rejects(env.wmgr.weather.create(await ok({ period })), env.rejects('E_VALIDATION'), JSON.stringify(period));
  await env.wmgr.weather.create(await ok());
  await assert.rejects(
    env.wmgr.weather.create(await ok()),
    (e) => e.code === 'E_VALIDATION' && /existe déjà pour cette période/.test(e.message),
  );
  await assert.rejects(env.wmgr.weather.create({ ...(await ok()), projectId: 'prj_absent' }), env.rejects('E_NOT_FOUND'));
});

test('dérogation du statut global : justification obligatoire, journalisée, sans effet si identique au calcul', async () => {
  const env = await weatherEnv();
  const evaluated = await env.wmgr.weather.evaluate(env.project.id);
  const dims = evaluated.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => dim(d.code, d.computedStatus, 'Motif'));
  const target = evaluated.global.status === 'red' ? 'amber' : 'red';
  await assert.rejects(
    env.wmgr.weather.create(env.winput({ dimensions: dims, globalOverride: { status: target } })),
    (e) => e.code === 'E_VALIDATION' && /dérogation du statut global exige une justification/.test(e.message),
  );
  await assert.rejects(
    env.wmgr.weather.create(env.winput({ dimensions: dims, globalOverride: { status: 'violet', justification: 'x' } })),
    env.rejects('E_VALIDATION'),
  );
  const same = await env.wmgr.weather.create(env.winput({ dimensions: dims, globalOverride: { status: evaluated.global.status } }));
  assert.equal(same.globalOverride, null, 'dérogation identique au calcul : ignorée');
  const forced = await env.wmgr.weather.create(
    env.winput({
      period: env.period({ start: '2026-04-01', end: '2026-04-30' }),
      dimensions: dims,
      globalOverride: { status: target, justification: 'Décision du comité' },
    }),
  );
  assert.equal(forced.globalStatus, target);
  assert.equal(forced.computedGlobalStatus, evaluated.global.status);
  assert.equal(forced.globalOverride.justification, 'Décision du comité');
  const entry = env.sharedAudit().find((e) => e.action === 'weather.override');
  assert.equal(entry.reason, 'Décision du comité');
});

test('règles réglables par l’Administrateur : le même projet change de statut avec d’autres seuils', async () => {
  const env = await weatherEnv();
  const before = await env.wmgr.weather.evaluate(env.project.id);
  assert.equal(before.dimensions.find((d) => d.code === 'budget').computedStatus, 'green');
  await assert.rejects(env.wmgr.weather.saveSettings({ thresholds: { budget: { amberSpentPercent: 30 } } }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(
    env.wadm.weather.saveSettings({ thresholds: { budget: { amberSpentPercent: 95, redSpentPercent: 90 } } }),
    env.rejects('E_VALIDATION'),
  );
  await env.wadm.weather.saveSettings({
    thresholds: { budget: { amberSpentPercent: 30, redSpentPercent: 35 } },
    globalRule: { redIfAmberAtLeast: 2 },
  });
  const after = await env.wmgr.weather.evaluate(env.project.id);
  assert.equal(after.dimensions.find((d) => d.code === 'budget').computedStatus, 'red', '40 % consommé ≥ 35 % : seuil rouge réglé');
  assert.equal(after.settings.globalRule.redIfAmberAtLeast, 2);
  assert.ok(env.sharedAudit().some((e) => e.action === 'weather.settings.update'));
  assert.equal(after.settings.thresholds.planning.redLateTasks, 5, 'seuils non modifiés : valeurs par défaut conservées');
});

test('modification d’un brouillon, actualisation des indicateurs, validation, puis météo figée', async () => {
  const env = await weatherEnv();
  const e = await env.wmgr.weather.evaluate(env.project.id);
  const dims = e.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => dim(d.code, d.computedStatus, 'Motif initial'));
  const w = await env.wmgr.weather.create(env.winput({ dimensions: dims }));
  const updated = await env.wmgr.weather.update(w.id, {
    summary: 'Commentaire de direction',
    decisionsRequested: [{ text: 'Valider le budget complémentaire', ownerId: env.sponsor.id, dueDate: '2026-04-15' }],
    nextSteps: [{ text: 'Recette utilisateur' }],
    dimensions: [dim('quality', 'amber', 'Défauts en recette')],
  });
  assert.equal(updated.summary, 'Commentaire de direction');
  assert.equal(status(updated, 'quality'), 'amber');
  assert.equal(updated.decisionsRequested[0].ownerId, env.sponsor.id);
  await assert.rejects(env.wmgr.weather.update(w.id, { nextSteps: [{ text: '' }] }), env.rejects('E_VALIDATION'));
  await assert.rejects(
    env.wmgr.weather.update(w.id, { decisionsRequested: [{ text: 'x', ownerId: 'res_fantome' }] }),
    env.rejects('E_VALIDATION'),
  );
  await assert.rejects(env.wmgr.weather.update(w.id, { dimensions: [dim('quality', 'red', '')] }), env.rejects('E_VALIDATION'));
  // Les données réelles changent : actualisation des indicateurs, statuts choisis conservés.
  await env.wmgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Nouveau critique',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  const refreshed = await env.wmgr.weather.refresh(w.id);
  assert.equal(refreshed.indicators.risks.critical, 1);
  assert.equal(refreshed.dimensions.find((d) => d.code === 'risks').computedStatus, 'red');
  assert.equal(status(refreshed, 'risks'), 'green', 'statut choisi conservé tant que l’on n’applique pas le calcul');
  const applied = await env.wmgr.weather.refresh(w.id, { applyComputed: true });
  assert.equal(status(applied, 'risks'), 'red');
  await assert.rejects(
    env.wmgr.weather.validate(w.id),
    (e2) => e2.code === 'E_VALIDATION' && /Justification manquante pour « Risques »/.test(e2.message),
    'non vert sans justification',
  );
  await env.wmgr.weather.update(w.id, { dimensions: [dim('risks', 'red', 'Risque critique ouvert')] });
  const validated = await env.wmgr.weather.validate(w.id);
  assert.equal(validated.state, 'validated');
  assert.ok(validated.approvedAt);
  assert.equal(validated.approvedBy, 'usr_MANAGER');
  await assert.rejects(env.wmgr.weather.update(w.id, { summary: 'x' }), env.rejects('E_VALIDATION'), 'validée : figée');
  await assert.rejects(env.wmgr.weather.refresh(w.id), env.rejects('E_VALIDATION'));
  await assert.rejects(env.wmgr.weather.validate(w.id), env.rejects('E_VALIDATION'), 'déjà validée');
  const actions = env.sharedAudit().map((a) => a.action);
  for (const a of ['weather.create', 'weather.update', 'weather.validate']) assert.ok(actions.includes(a), a);
});

test('historique et comparaison avec la période précédente : tendance, dimensions, indicateurs, série et matrice', async () => {
  const env = await weatherEnv();
  const make = async (period, tweak) => {
    const e = await env.wmgr.weather.evaluate(env.project.id, { periodEnd: period.end });
    const dims = e.dimensions
      .filter((d) => d.computedStatus && d.computedStatus !== 'green')
      .map((d) => dim(d.code, d.computedStatus, 'Motif'));
    const w = await env.wmgr.weather.create(
      env.winput({ period, dimensions: [...dims.filter((d) => !tweak.some((t) => t.code === d.code)), ...tweak] }),
    );
    return env.wmgr.weather.validate(w.id);
  };
  const march = await make(env.period(), [dim('quality', 'red', 'Qualité insuffisante')]);
  assert.equal(march.globalStatus, 'red');
  assert.equal(march.globalTrend, 'stable', 'première météo : pas de tendance');
  const april = await make(env.period({ start: '2026-04-01', end: '2026-04-30', label: 'Avril 2026' }), [
    dim('quality', 'amber', 'Qualité en cours de correction'),
  ]);
  assert.equal(april.previousWeatherId, march.id);
  assert.equal(april.globalStatus, 'amber');
  assert.equal(april.globalTrend, 'improving');
  assert.equal(april.dimensions.find((d) => d.code === 'quality').trend, 'improving');
  const comparison = await env.wusr.history.compare(april.id);
  assert.deepEqual([comparison.global.from, comparison.global.to, comparison.global.trend], ['red', 'amber', 'improving']);
  assert.equal((await env.wusr.history.compare(march.id)).hasPrevious, false);
  const history = await env.wusr.history.history(env.project.id);
  assert.deepEqual(
    history.map((h) => h.period.label),
    ['Avril 2026', 'Mars 2026'],
    'la plus récente d’abord',
  );
  assert.equal(history[0].comparison.global.trend, 'improving');
  assert.deepEqual([history[0].comparison.global.from, history[0].comparison.global.to], ['red', 'amber']);
  assert.equal(history[1].comparison.hasPrevious, false);
  assert.equal(history[0].comparison.dimensions.find((d) => d.code === 'quality').changed, true);
  const series = await env.wusr.history.series(env.project.id);
  assert.deepEqual(
    series.map((p) => [p.period.label, p.status, p.score]),
    [
      ['Mars 2026', 'red', 2],
      ['Avril 2026', 'amber', 1],
    ],
    'ordre chronologique',
  );
  const matrix = await env.wusr.history.matrix(env.project.id);
  assert.deepEqual(
    matrix.periods.map((p) => p.label),
    ['Mars 2026', 'Avril 2026'],
  );
  assert.deepEqual(matrix.rows.find((r) => r.code === 'quality').cells, ['red', 'amber']);
  assert.equal(matrix.rows.length, 9);
  assert.equal((await env.wusr.weather.current(env.project.id)).period.label, 'Avril 2026');
  assert.equal((await env.wusr.weather.latestValidated(env.project.id)).id, april.id);
});

test('permissions : lecture pour tous, écriture et validation pour Gestionnaire et Administrateur, règles pour l’Administrateur', async () => {
  const env = await weatherEnv();
  const e = await env.wmgr.weather.evaluate(env.project.id);
  const dims = e.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => dim(d.code, d.computedStatus, 'Motif'));
  const w = await env.wmgr.weather.create(env.winput({ dimensions: dims }));
  assert.equal((await env.wusr.weather.get(w.id)).id, w.id);
  assert.equal((await env.wusr.weather.evaluate(env.project.id)).dimensions.length, 9);
  for (const attempt of [
    () => env.wusr.weather.create(env.winput()),
    () => env.wusr.weather.update(w.id, { summary: 'x' }),
    () => env.wusr.weather.refresh(w.id),
    () => env.wusr.weather.validate(w.id),
    () => env.wusr.weather.saveSettings({}),
    () => env.wmgr.weather.saveSettings({}),
  ])
    await assert.rejects(attempt(), env.rejects('E_FORBIDDEN'));
  assert.equal((await env.wadm.weather.validate(w.id)).state, 'validated');
});

test('un projet réservé aux gestionnaires reste invisible : sa météo aussi', async () => {
  const env = await weatherEnv();
  const { projectInput } = await import('../../helpers/project-fixtures.js');
  const { project: secret } = await env.mgr.projects.service.create(
    projectInput(env.manager.id, { code: 'PRJ-2026-009', name: 'Réservé', visibility: 'managers' }),
  );
  const e = await env.wmgr.weather.evaluate(secret.id);
  const dims = e.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => dim(d.code, d.computedStatus, 'Motif'));
  const w = await env.wmgr.weather.create({ projectId: secret.id, period: env.period(), dimensions: dims });
  await assert.rejects(env.wusr.weather.get(w.id), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.wusr.weather.list(secret.id), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.wusr.weather.evaluate(secret.id), env.rejects('E_NOT_FOUND'));
});
