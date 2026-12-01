import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsEnv, rejects } from '../../helpers/settings-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';

test('R1 : un champ personnalisé « constructor » est refusé ; les fichiers de données restent lisibles', async () => {
  const env = await settingsEnv();
  await assert.rejects(
    env.admin_.fields.create({ entity: 'project', key: 'constructor', label: 'Test', type: 'text' }),
    rejects('E_VALIDATION'),
  );
  await assert.rejects(
    env.admin_.fields.create({ entity: 'task', key: 'prototype', label: 'Test', type: 'text' }),
    rejects('E_VALIDATION'),
  );
  // Un champ ordinaire fonctionne et son fichier se relit sans erreur.
  await env.admin_.fields.create({ entity: 'project', key: 'cost_center', label: 'Centre de coût', type: 'text' });
  await env.as('manager').service.create(projectInput(env.manager.id, { custom: { cost_center: 'A1' } }));
  assert.equal(env.disk('projects.json').projects.at(-1).custom.cost_center, 'A1');
  assert.equal(env.disk('settings.json').customFields.length, 1);
});
