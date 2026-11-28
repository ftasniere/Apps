import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededEnv } from '../../helpers/projects.js';
import { projectInput } from '../../helpers/project-fixtures.js';

const code = (c) => (e) => e.code === c;

test('l’Administrateur définit des champs personnalisés (persistés dans settings.json, journalisés)', async () => {
  const env = await seededEnv();
  const def = await env.admin.customFields.create({ key: 'cost_center', label: 'Centre de coût', type: 'text', required: true });
  assert.match(def.id, /^cfd_/);
  assert.deepEqual([def.entity, def.active], ['project', true]);
  assert.equal(env.disk('settings.json').customFields[0].key, 'cost_center');
  assert.ok(env.localActions().includes('customfield.create'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'customfield.create'));
});

test('seul l’Administrateur définit les champs ; tous les profils connectés les lisent', async () => {
  const env = await seededEnv();
  await assert.rejects(() => env.as('manager').customFields.create({ key: 'x_y', label: 'X', type: 'text' }), code('E_FORBIDDEN'));
  await env.admin.customFields.create({ key: 'domain', label: 'Domaine', type: 'list', options: ['RH', 'Finance'] });
  assert.equal((await env.as('user').service.listCustomFields()).length, 1);
});

test('validation des définitions : clé, libellé, type, options, unicité', async () => {
  const env = await seededEnv();
  const bad = (def) => assert.rejects(() => env.admin.customFields.create(def), code('E_VALIDATION'));
  await bad({ key: 'Mauvaise Clé', label: 'X', type: 'text' });
  await bad({ key: 'ok_key', label: '', type: 'text' });
  await bad({ key: 'ok_key', label: 'X', type: 'couleur' });
  await bad({ key: 'ok_key', label: 'X', type: 'list', options: [] });
  await bad({ key: 'ok_key', label: 'X', type: 'list', options: ['A', 'A'] });
  await env.admin.customFields.create({ key: 'ok_key', label: 'X', type: 'text' });
  await bad({ key: 'ok_key', label: 'Autre', type: 'text' });
});

test('les champs personnalisés sont saisis et contrôlés dans les projets', async () => {
  const env = await seededEnv();
  await env.admin.customFields.create({ key: 'cost_center', label: 'Centre de coût', type: 'text', required: true });
  await env.admin.customFields.create({ key: 'domain', label: 'Domaine', type: 'list', options: ['RH', 'Finance'] });
  const svc = env.as('manager').service;
  await assert.rejects(
    () => svc.create(projectInput(env.manager.id)),
    (e) => Boolean(e.details.errors['custom.cost_center']),
  );
  await assert.rejects(
    () => svc.create(projectInput(env.manager.id, { custom: { cost_center: 'CC-1', domain: 'Achats' } })),
    (e) => Boolean(e.details.errors['custom.domain']),
  );
  const { project } = await svc.create(projectInput(env.manager.id, { custom: { cost_center: 'CC-1', domain: 'RH' } }));
  assert.deepEqual(env.disk('projects.json').projects[0].custom, { cost_center: 'CC-1', domain: 'RH' });
  assert.deepEqual((await svc.get(project.id)).custom, { cost_center: 'CC-1', domain: 'RH' });
});

test('désactivation : les valeurs existantes restent, le champ n’est plus exigé ; clé et type figés', async () => {
  const env = await seededEnv();
  const def = await env.admin.customFields.create({ key: 'cost_center', label: 'Centre de coût', type: 'text', required: true });
  const { project } = await env.as('manager').service.create(projectInput(env.manager.id, { custom: { cost_center: 'CC-1' } }));
  await env.admin.customFields.setActive(def.id, false);
  assert.equal((await env.as('manager').service.update(project.id, { progress: 50 })).project.custom.cost_center, 'CC-1');
  await env.as('manager').service.create(projectInput(env.manager.id, { code: 'PRJ-2026-002' }));
  await assert.rejects(() => env.admin.customFields.update(def.id, { key: 'autre' }), code('E_VALIDATION'));
  await assert.rejects(() => env.admin.customFields.update(def.id, { type: 'number' }), code('E_VALIDATION'));
  const renamed = await env.admin.customFields.update(def.id, { label: 'Centre de coûts' });
  assert.equal(renamed.label, 'Centre de coûts');
  const entry = env.memory.list().findLast((e) => e.action === 'customfield.update');
  assert.deepEqual([entry.oldValue.label, entry.newValue.label], ['Centre de coût', 'Centre de coûts']);
});
