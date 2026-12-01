import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsEnv, rejects } from '../../helpers/settings-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { governanceEnv, riskInput } from '../../helpers/governance-env.js';

const field = (extra = {}) => ({ entity: 'project', key: 'cost_center', label: 'Centre de coût', type: 'text', ...extra });

test('création d’un champ texte : persisté avec son entité, journalisé, version précédente conservée', async () => {
  const env = await settingsEnv();
  const created = await env.admin_.fields.create(field({ required: true, showInList: true }));
  assert.match(created.id, /^cfd_/);
  assert.deepEqual([created.entity, created.type, created.active, created.exportable], ['project', 'text', true, true]);
  assert.equal(env.disk('settings.json').customFields[0].key, 'cost_center');
  const entry = env.sharedAudit().find((e) => e.action === 'customfield.create');
  assert.deepEqual([entry.newValue.key, entry.newValue.entity], ['cost_center', 'project']);
  assert.equal((await env.admin_.settings.listVersions()).length, 1);
});

test('création d’un champ liste (options en ligne puis liste de valeurs partagée)', async () => {
  const env = await settingsEnv();
  await env.admin_.fields.create(field({ key: 'domaine', label: 'Domaine', type: 'list', options: ['RH', 'Finance'] }));
  const list = await env.admin_.fields.createValueList({
    name: 'Zones',
    values: [
      { code: 'eu', label: 'Europe' },
      { code: 'am', label: 'Amériques' },
    ],
  });
  await env.admin_.fields.create(field({ key: 'zone', label: 'Zone', type: 'list', listId: list.id }));
  const svc = env.as('manager').service;
  await assert.rejects(svc.create(projectInput(env.manager.id, { custom: { domaine: 'Achats' } })), (e) =>
    Boolean(e.details.errors['custom.domaine']),
  );
  await assert.rejects(svc.create(projectInput(env.manager.id, { custom: { zone: 'asie' } })), (e) =>
    Boolean(e.details.errors['custom.zone']),
  );
  const { project } = await svc.create(projectInput(env.manager.id, { custom: { domaine: 'RH', zone: 'eu' } }));
  assert.deepEqual(project.custom, { domaine: 'RH', zone: 'eu' });
});

test('création d’un champ conditionnel : exigé seulement quand la condition est vraie, masqué sinon', async () => {
  const env = await settingsEnv();
  await env.admin_.fields.create(field({ key: 'domaine', label: 'Domaine', type: 'list', options: ['RH', 'Finance'] }));
  await env.admin_.fields.create(
    field({
      key: 'budget_rh',
      label: 'Budget RH',
      type: 'number',
      visibleWhen: { field: 'domaine', op: 'eq', value: 'RH' },
      requiredWhen: { field: 'domaine', op: 'eq', value: 'RH' },
    }),
  );
  await assert.rejects(
    env.admin_.fields.create(field({ key: 'oups', visibleWhen: { field: 'fantome', op: 'eq', value: 1 } })),
    rejects('E_VALIDATION'),
  );
  const svc = env.as('manager').service;
  await assert.rejects(svc.create(projectInput(env.manager.id, { custom: { domaine: 'RH' } })), (e) =>
    Boolean(e.details.errors['custom.budget_rh']),
  );
  const { project: finance } = await svc.create(
    projectInput(env.manager.id, { code: 'PRJ-2026-002', custom: { domaine: 'Finance', budget_rh: 99 } }),
  );
  assert.deepEqual(finance.custom, { domaine: 'Finance' }, 'valeur d’un champ masqué non conservée');
  const { project: rh } = await svc.create(
    projectInput(env.manager.id, { code: 'PRJ-2026-003', custom: { domaine: 'RH', budget_rh: 1200 } }),
  );
  assert.equal(rh.custom.budget_rh, 1200);
});

test('obligatoire conditionnel sur un champ standard : le statut « En risque » exige une justification', async () => {
  const env = await settingsEnv();
  await env.admin_.fields.create(
    field({ key: 'justif', label: 'Justification', requiredWhen: { field: 'status', op: 'eq', value: 'at_risk' } }),
  );
  const svc = env.as('manager').service;
  const { project } = await svc.create(projectInput(env.manager.id));
  await assert.rejects(svc.update(project.id, { status: 'at_risk', custom: {} }), (e) => Boolean(e.details.errors['custom.justif']));
  const { project: updated } = await svc.update(project.id, { status: 'at_risk', custom: { justif: 'Retard fournisseur' } });
  assert.equal(updated.custom.justif, 'Retard fournisseur');
});

test('champ formule : calculé à l’enregistrement, valeur fournie ignorée', async () => {
  const env = await settingsEnv();
  await env.admin_.fields.create(field({ key: 'prix', label: 'Prix', type: 'number' }));
  await env.admin_.fields.create(field({ key: 'qte', label: 'Quantité', type: 'number' }));
  await env.admin_.fields.create(field({ key: 'total', label: 'Total', type: 'formula', expression: '[prix] * [qte]' }));
  await assert.rejects(env.admin_.fields.create(field({ key: 'bad', type: 'formula', expression: '[prix] +' })), rejects('E_VALIDATION'));
  const { project } = await env.as('manager').service.create(projectInput(env.manager.id, { custom: { prix: 12.5, qte: 4, total: 1 } }));
  assert.equal(project.custom.total, 50);
});

test('un nouveau champ obligatoire ne casse pas les données existantes (lecture, liste, export, modifications partielles)', async () => {
  const env = await settingsEnv();
  const svc = env.as('manager').service;
  const { project } = await svc.create(projectInput(env.manager.id));
  await env.admin_.fields.create(field({ required: true }));
  assert.equal((await svc.get(project.id)).id, project.id);
  assert.equal((await svc.list()).total, 1);
  assert.ok((await svc.exportAs('csv')).text.includes(project.name));
  const { project: updated } = await svc.update(project.id, { progress: 40 });
  assert.equal(updated.progress, 40, 'modification sans toucher aux champs personnalisés : acceptée');
  await assert.rejects(svc.update(project.id, { custom: {} }), (e) => Boolean(e.details.errors['custom.cost_center']));
  await assert.rejects(svc.create(projectInput(env.manager.id, { code: 'PRJ-2026-009' })), rejects('E_VALIDATION'));
});

test('archivage d’un champ : valeurs conservées, plus exigé, clé / type / entité figés', async () => {
  const env = await settingsEnv();
  const def = await env.admin_.fields.create(field({ required: true }));
  const svc = env.as('manager').service;
  const { project } = await svc.create(projectInput(env.manager.id, { custom: { cost_center: 'CC-1' } }));
  await env.admin_.fields.setActive(def.id, false);
  assert.equal((await svc.get(project.id)).custom.cost_center, 'CC-1');
  await svc.create(projectInput(env.manager.id, { code: 'PRJ-2026-002' }));
  for (const patch of [{ key: 'autre' }, { type: 'number' }, { entity: 'task' }])
    await assert.rejects(env.admin_.fields.update(def.id, patch), rejects('E_VALIDATION'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'customfield.archive'));
  await env.admin_.fields.setActive(def.id, true);
  assert.equal((await env.admin_.fields.list({ entity: 'project' }))[0].active, true);
});

test('permissions : lecture pour tous, écriture réservée à l’Administrateur ; le Gestionnaire n’a aucun droit sur les champs', async () => {
  const env = await settingsEnv();
  await env.admin_.fields.create(field());
  assert.equal((await env.usr.fields.list({ entity: 'project' })).length, 1);
  await env.admin_.settings.saveOrg({ ...(await env.admin_.settings.getOrg()), managerRights: { templates: true, valueLists: true } });
  for (const who of [env.mgr, env.usr]) {
    await assert.rejects(who.fields.create(field({ key: 'autre_cle' })), rejects('E_FORBIDDEN'));
    await assert.rejects(who.fields.update((await env.admin_.fields.list())[0].id, { label: 'Piratage' }), rejects('E_FORBIDDEN'));
  }
});

test('prévisualisation : aucune écriture, aucun journal ; avertit des projets concernés', async () => {
  const env = await settingsEnv();
  await env.as('manager').service.create(projectInput(env.manager.id));
  const { status, preview } = await env.admin_.fields.create(field({ required: true }), { dryRun: true });
  assert.equal(status, 'preview');
  assert.ok(preview.warnings.some((w) => /obligatoire/i.test(w)));
  assert.equal(env.disk('settings.json').customFields.length, 0);
  assert.ok(!env.sharedAudit().some((e) => e.action === 'customfield.create'));
});

test('listes de valeurs : droit du Gestionnaire fermé par défaut, ouvert par l’Administrateur ; liste utilisée non archivable', async () => {
  const env = await settingsEnv();
  const input = {
    name: 'Priorités métier',
    values: [
      { code: 'a', label: 'Haute' },
      { code: 'b', label: 'Basse' },
    ],
  };
  await assert.rejects(env.mgr.fields.createValueList(input), rejects('E_FORBIDDEN'));
  await assert.rejects(env.usr.fields.createValueList(input), rejects('E_FORBIDDEN'));
  await env.admin_.settings.saveOrg({ ...(await env.admin_.settings.getOrg()), managerRights: { templates: false, valueLists: true } });
  const list = await env.mgr.fields.createValueList(input);
  assert.ok(env.sharedAudit().some((e) => e.action === 'settings.valuelist.create'));
  const updated = await env.mgr.fields.updateValueList(list.id, { values: [...input.values, { code: 'c', label: 'Moyenne' }] });
  assert.equal(updated.values.length, 3);
  await env.admin_.fields.create(field({ key: 'prio_metier', label: 'Priorité', type: 'list', listId: list.id }));
  await assert.rejects(env.mgr.fields.archiveValueList(list.id), rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.fields.createValueList({ name: 'Vide', values: [] }), rejects('E_VALIDATION'));
  await assert.rejects(
    env.mgr.fields.createValueList({
      name: 'Doublons',
      values: [
        { code: 'x', label: 'X' },
        { code: 'x', label: 'Y' },
      ],
    }),
    rejects('E_VALIDATION'),
  );
});

test('retirer une valeur d’une liste utilisée ne casse pas les données : la valeur reste affichable et tolérée', async () => {
  const env = await settingsEnv();
  const list = await env.admin_.fields.createValueList({
    name: 'Zones',
    values: [
      { code: 'eu', label: 'Europe' },
      { code: 'am', label: 'Amériques' },
    ],
  });
  await env.admin_.fields.create(field({ key: 'zone', label: 'Zone', type: 'list', listId: list.id }));
  const svc = env.as('manager').service;
  const { project } = await svc.create(projectInput(env.manager.id, { custom: { zone: 'am' } }));
  await env.admin_.fields.updateValueList(list.id, { values: [{ code: 'eu', label: 'Europe' }] });
  assert.equal((await svc.get(project.id)).custom.zone, 'am');
  const { project: again } = await svc.update(project.id, { progress: 10, custom: { zone: 'am' } });
  assert.equal(again.custom.zone, 'am', 'valeur inchangée : tolérée');
  await assert.rejects(svc.update(project.id, { custom: { zone: 'asie' } }), rejects('E_VALIDATION'));
});

test('champs visibles dans les listes, filtrables, exportables (projets)', async () => {
  const env = await settingsEnv();
  await env.admin_.fields.create(
    field({ key: 'domaine', label: 'Domaine', type: 'list', options: ['RH', 'Finance'], showInList: true, filterable: true }),
  );
  await env.admin_.fields.create(field({ key: 'secret_interne', label: 'Réservé', exportable: false }));
  const svc = env.as('manager').service;
  await svc.create(projectInput(env.manager.id, { name: 'Projet RH', custom: { domaine: 'RH', secret_interne: 'x' } }));
  await svc.create(projectInput(env.manager.id, { code: 'PRJ-2026-002', name: 'Projet Finance', custom: { domaine: 'Finance' } }));
  const filtered = await svc.list({ custom: { domaine: 'RH' } });
  assert.deepEqual(
    filtered.items.map((p) => p.name),
    ['Projet RH'],
  );
  const defs = await svc.listCustomFields();
  assert.deepEqual(
    defs.filter((d) => d.showInList).map((d) => d.key),
    ['domaine'],
  );
  const csv = (await svc.exportAs('csv')).text;
  assert.match(csv.split('\r\n')[0], /Domaine/);
  assert.doesNotMatch(csv, /Réservé/);
  assert.doesNotMatch(csv, /;x/);
});

test('autres entités : champ obligatoire sur les risques et les décisions, valeurs conservées', async () => {
  const env = await governanceEnv();
  await env.admin.customFields.create({ entity: 'risk', key: 'cause', label: 'Cause racine', type: 'text', required: true });
  await env.admin.customFields.create({ entity: 'decision', key: 'ref_comite', label: 'Réf. comité', type: 'text' });
  await assert.rejects(env.gov.risks.create(env.project.id, riskInput(env.manager.id)), (e) => Boolean(e.details.errors['custom.cause']));
  const risk = await env.gov.risks.create(env.project.id, riskInput(env.manager.id, { custom: { cause: 'Fournisseur unique' } }));
  assert.equal(env.disk('risks.json').risks[0].custom.cause, 'Fournisseur unique');
  assert.equal((await env.gov.risks.get(env.project.id, risk.id)).custom.cause, 'Fournisseur unique');
  const decision = await env.gov.decisions.create(env.project.id, { subject: 'D', custom: { ref_comite: 'CP-12' } });
  assert.equal(decision.custom.ref_comite, 'CP-12');
  await assert.rejects(
    env.gov.decisions.create(env.project.id, { subject: 'E', custom: { cause: 'mauvaise entité' } }),
    rejects('E_VALIDATION'),
  );
});

test('ressources et tâches : champs personnalisés pris en charge', async () => {
  const env = await settingsEnv();
  await env.admin_.fields.create(field({ entity: 'resource', key: 'matricule', label: 'Matricule', type: 'text', required: true }));
  await assert.rejects(env.as('admin').service.createResource({ displayName: 'Sans matricule' }), (e) =>
    Boolean(e.details.errors['custom.matricule']),
  );
  const { resource } = await env.as('admin').service.createResource({ displayName: 'Avec matricule', custom: { matricule: 'M-42' } });
  assert.equal(resource.custom.matricule, 'M-42');
});

test('tâches : champ personnalisé obligatoire contrôlé, valeurs conservées', async () => {
  const { planningEnv } = await import('../../helpers/planning-env.js');
  const env = await planningEnv();
  await env.admin.customFields.create({ entity: 'task', key: 'lot', label: 'Lot', type: 'text', required: true });
  await assert.rejects(env.svc.createTask(env.project.id, { name: 'Sans lot', durationDays: 2 }), (e) => /Lot/.test(e.message));
  const { task } = await env.svc.createTask(env.project.id, { name: 'Avec lot', durationDays: 2, custom: { lot: 'L1' } });
  assert.equal(task.custom.lot, 'L1');
  const { task: renamed } = await env.svc.updateTask(task.id, { name: 'Renommée' });
  assert.equal(renamed.custom.lot, 'L1', 'une modification qui ne touche pas aux champs personnalisés les conserve');
  await assert.rejects(env.svc.updateTask(task.id, { custom: {} }), (e) => /Lot/.test(e.message));
});
