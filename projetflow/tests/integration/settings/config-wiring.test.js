import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsEnv } from '../../helpers/settings-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { DEFAULT_ORG } from '../../../src/modules/settings/config.js';

test('jours ouvrés configurables : la semaine de 4 jours décale le planning', async () => {
  const env = await settingsEnv();
  const { project } = await env
    .as('manager')
    .service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const { task: before } = await env.mgr.planning.service.createTask(project.id, { name: 'Cinq jours', durationDays: 5 });
  assert.equal(before.end, '2026-03-06', 'semaine lundi-vendredi');
  await env.admin_.settings.saveOrg({ ...DEFAULT_ORG, weekdays: [1, 2, 3, 4] });
  const { task: after } = await env.mgr.planning.service.createTask(project.id, { name: 'Autre cinq jours', durationDays: 5 });
  assert.equal(after.end, '2026-03-09', 'lundi à jeudi, puis le lundi suivant');
});

test('seuils d’alerte configurables : le budget consommé déclenche l’alerte selon le seuil choisi', async () => {
  const env = await settingsEnv();
  const money = (n) => ({ amountMinor: n, currency: 'EUR' });
  await env
    .as('manager')
    .service.create(projectInput(env.manager.id, { budget: { planned: money(100_000), committed: money(0), spent: money(95_000) } }));
  const types = async () => (await env.mgr.governance.alerts.list()).open.map((a) => [a.type, a.severity]);
  assert.deepEqual(await types(), [['project.budget', 'warning']], 'seuil d’avertissement par défaut : 90 %');
  await env.admin_.settings.saveThresholds({ budget: { warningPercent: 98, criticalPercent: 100 } });
  assert.deepEqual(await types(), []);
  await env.admin_.settings.saveThresholds({ budget: { warningPercent: 50, criticalPercent: 90 } });
  assert.deepEqual(await types(), [['project.budget', 'critical']]);
});

test('seuil de criticité des risques : paramétré dans la gouvernance, consulté depuis le paramétrage', async () => {
  const env = await settingsEnv();
  const matrix = await env.mgr.governance.settings.get();
  assert.equal(matrix.alertLevel, 'critical');
  await env.admin_.governance.settings.save({ ...matrix, alertLevel: 'high' });
  assert.equal((await env.usr.governance.settings.get()).alertLevel, 'high');
});
