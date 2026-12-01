import { test } from 'node:test';
import assert from 'node:assert/strict';
import { communicationEnv, validatedCommunication } from '../../helpers/communication-env.js';

test('parties prenantes : création, validation des échelles, modification, suppression logique avec motif, restauration', async () => {
  const env = await communicationEnv();
  for (const bad of [
    { name: '' },
    { influence: 0 },
    { interest: 6 },
    { influence: 2.5 },
    { supportLevel: 'fan' },
    { preferredChannel: 'fax' },
    { communicationFrequency: 'daily' },
  ])
    await assert.rejects(env.mgr.stakeholders.create(env.people(bad)), env.rejects('E_VALIDATION'), JSON.stringify(bad));
  const s = await env.mgr.stakeholders.create(env.people());
  assert.equal(s.deletedAt, null);
  const updated = await env.mgr.stakeholders.update(s.id, {
    influence: 2,
    supportLevel: 'reluctant',
    consent: { given: true, date: '2026-03-02', basis: 'Accord écrit' },
  });
  assert.deepEqual([updated.influence, updated.supportLevel, updated.consent.given], [2, 'reluctant', true]);
  await assert.rejects(env.mgr.stakeholders.update(s.id, { consent: { given: 'oui' } }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.stakeholders.remove(s.id, '  '), env.rejects('E_VALIDATION'), 'motif obligatoire');
  await env.mgr.stakeholders.remove(s.id, 'A quitté le projet');
  assert.equal((await env.mgr.stakeholders.list(env.project.id)).length, 0);
  await assert.rejects(env.mgr.stakeholders.get(s.id), env.rejects('E_NOT_FOUND'));
  const kept = env.disk('stakeholders.json').stakeholders.find((x) => x.id === s.id);
  assert.ok(kept.deletedAt, 'la fiche reste dans le fichier (suppression logique)');
  assert.equal(kept.deletedReason, 'A quitté le projet');
  assert.equal((await env.adm.stakeholders.list(env.project.id, { includeDeleted: true })).length, 1);
  assert.equal(
    (await env.usr.stakeholders.list(env.project.id, { includeDeleted: true })).length,
    0,
    'Utilisateur : jamais les supprimées',
  );
  await env.mgr.stakeholders.restore(s.id);
  assert.equal((await env.mgr.stakeholders.list(env.project.id)).length, 1);
  const actions = env.sharedAudit().map((e) => e.action);
  for (const a of ['stakeholder.create', 'stakeholder.update', 'stakeholder.delete', 'stakeholder.restore'])
    assert.ok(actions.includes(a), a);
});

test('matrice influence × intérêt : quadrants selon le seuil réglé par l’Administrateur ; impact et classement', async () => {
  const env = await communicationEnv();
  const a = await env.mgr.stakeholders.create(env.people({ name: 'Alice', influence: 5, interest: 5 }));
  const b = await env.mgr.stakeholders.create(env.people({ name: 'Bruno', influence: 5, interest: 1 }));
  const c = await env.mgr.stakeholders.create(env.people({ name: 'Chloé', influence: 1, interest: 4 }));
  await env.mgr.stakeholders.create(env.people({ name: 'Denis', influence: 1, interest: 1 }));
  const matrix = await env.usr.stakeholders.matrix(env.project.id);
  assert.equal(matrix.total, 4);
  assert.deepEqual(Object.fromEntries(Object.entries(matrix.quadrants).map(([k, v]) => [k, v.map((s) => s.name)])), {
    manage_closely: ['Alice'],
    keep_satisfied: ['Bruno'],
    keep_informed: ['Chloé'],
    monitor: ['Denis'],
  });
  assert.equal(matrix.threshold, 3);
  await env.adm.communications.saveSettings({ stakeholderThreshold: 5 });
  const strict = await env.usr.stakeholders.matrix(env.project.id);
  assert.deepEqual(
    strict.quadrants.manage_closely.map((s) => s.name),
    ['Alice'],
  );
  assert.deepEqual(
    strict.quadrants.keep_informed.map((s) => s.name),
    [],
    'avec un seuil de 5, intérêt 4 est « faible »',
  );
  const impacted = await env.usr.stakeholders.mostImpacted(env.project.id, 2);
  assert.deepEqual(
    impacted.map((s) => [s.name, s.impact]),
    [
      ['Alice', 25],
      ['Bruno', 5],
    ],
  );
  assert.ok(a.id && b.id && c.id);
});

test('interactions, plan d’engagement, confidentialité (fiche masquée à l’Utilisateur) et permissions', async () => {
  const env = await communicationEnv();
  const open = await env.mgr.stakeholders.create(env.people({ name: 'Ouverte' }));
  const secret = await env.mgr.stakeholders.create(env.people({ name: 'Confidentielle', confidential: true }));
  await assert.rejects(env.mgr.stakeholders.addInteraction(open.id, { date: '2026-13-45', summary: 'x' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.stakeholders.addInteraction(open.id, { summary: ' ' }), env.rejects('E_VALIDATION'));
  const withHistory = await env.mgr.stakeholders.addInteraction(open.id, {
    date: '2026-03-03',
    type: 'meeting',
    summary: 'Point de cadrage',
  });
  assert.equal(withHistory.interactions.length, 1);
  const engaged = await env.mgr.stakeholders.update(open.id, {
    engagement: {
      objective: 'Obtenir le soutien du métier',
      actions: [{ id: 'a1', title: 'Atelier', ownerId: env.manager.id, dueDate: '2026-04-01', done: false }],
    },
  });
  assert.equal(engaged.engagement.actions.length, 1);
  await assert.rejects(
    env.mgr.stakeholders.update(open.id, {
      engagement: { objective: '', actions: [{ id: 'a2', title: 'Sans responsable inconnu', ownerId: 'res_fantome' }] },
    }),
    env.rejects('E_VALIDATION'),
  );
  assert.deepEqual(
    (await env.usr.stakeholders.list(env.project.id)).map((s) => s.name),
    ['Ouverte'],
  );
  await assert.rejects(env.usr.stakeholders.get(secret.id), env.rejects('E_NOT_FOUND'));
  assert.equal((await env.mgr.stakeholders.list(env.project.id)).length, 2);
  for (const attempt of [
    () => env.usr.stakeholders.create(env.people()),
    () => env.usr.stakeholders.update(open.id, { notes: 'x' }),
    () => env.usr.stakeholders.remove(open.id, 'x'),
    () => env.usr.stakeholders.addInteraction(open.id, { summary: 'x' }),
  ])
    await assert.rejects(attempt(), env.rejects('E_FORBIDDEN'));
  for (let i = 0; i < 105; i += 1) await env.mgr.stakeholders.addInteraction(open.id, { date: '2026-03-04', summary: `Interaction ${i}` });
  assert.equal((await env.mgr.stakeholders.get(open.id)).interactions.length, 100, 'historique plafonné');
});

test('plan de communication : un plan par projet, éléments planifiés, indicateurs, matérialisation en brouillon', async () => {
  const env = await communicationEnv();
  assert.equal(await env.usr.plan.get(env.project.id), null);
  const plan = await env.mgr.plan.save(env.project.id, {
    objectives: ['Informer les équipes', 'Obtenir l’adhésion'],
    audiences: ['sponsor', 'project_team'],
    keyMessages: [{ audience: 'sponsor', message: 'Le projet respecte son budget.' }],
    channels: ['email', 'meeting'],
    frequency: 'weekly',
    ownerId: env.manager.id,
    indicators: [{ code: 'done', target: 80 }],
  });
  assert.equal(plan.projectId, env.project.id);
  const again = await env.mgr.plan.save(env.project.id, { objectives: ['Un seul objectif'] });
  assert.equal(again.id, plan.id, 'un seul plan par projet');
  assert.equal(env.disk('communication-plan.json').plans.length, 1);
  for (const bad of [
    { audiences: ['martiens'] },
    { channels: ['pigeon'] },
    { keyMessages: [{ audience: 'sponsor', message: '' }] },
    { ownerId: 'res_fantome' },
    { frequency: 'daily' },
  ])
    await assert.rejects(env.mgr.plan.save(env.project.id, bad), env.rejects('E_VALIDATION'), JSON.stringify(bad));
  const first = await env.mgr.plan.saveItem(env.project.id, {
    title: 'Lancement',
    audience: 'sponsor',
    channel: 'email',
    dueDate: '2020-01-01',
    ownerId: env.manager.id,
  });
  const second = await env.mgr.plan.saveItem(env.project.id, {
    title: 'Point mensuel',
    audience: 'project_team',
    channel: 'meeting',
    frequency: 'monthly',
    dueDate: '2099-01-01',
  });
  await assert.rejects(env.mgr.plan.saveItem(env.project.id, { title: '', audience: 'sponsor' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.plan.saveItem(env.project.id, { id: 'cpi_absent', title: 'x' }), env.rejects('E_NOT_FOUND'));
  assert.deepEqual(await env.usr.plan.indicators(env.project.id), { hasPlan: true, planned: 2, done: 0, late: 1, awaitingValidation: 0 });
  const draft = await env.mgr.plan.materialize(env.project.id, first.id);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.fromPlanItem, first.id);
  await assert.rejects(env.mgr.plan.materialize(env.project.id, first.id), env.rejects('E_VALIDATION'), 'déjà matérialisé');
  await env.mgr.communications.update(draft.id, { content: 'Message de lancement.', approverId: env.sponsor.id });
  await env.mgr.communications.submit(draft.id);
  assert.equal((await env.usr.plan.indicators(env.project.id)).awaitingValidation, 1);
  await env.adm.communications.validate(draft.id, { decision: 'approved' });
  await env.mgr.communications.send(draft.id, { confirm: true });
  assert.deepEqual(await env.usr.plan.indicators(env.project.id), { hasPlan: true, planned: 2, done: 1, late: 0, awaitingValidation: 0 });
  await env.mgr.plan.removeItem(env.project.id, second.id);
  assert.equal((await env.usr.plan.get(env.project.id)).items.length, 1);
  await assert.rejects(env.usr.plan.save(env.project.id, { objectives: ['x'] }), env.rejects('E_FORBIDDEN'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'commplan.save'));
});

test('modèles de message : CRUD, 8 modèles standards idempotents, rendu texte uniquement, droits', async () => {
  const env = await communicationEnv();
  assert.equal((await env.mgr.templates.seedStandard()).created, 8);
  assert.equal((await env.mgr.templates.seedStandard()).created, 0);
  const list = await env.usr.templates.list();
  assert.equal(list.length, 8);
  for (const t of list) {
    const out = await env.usr.templates.render(t.id, { projectId: env.project.id });
    assert.deepEqual(out.problems, [], t.name);
    assert.ok(out.text.length > 20, t.name);
  }
  const custom = await env.mgr.templates.create({
    name: 'Mien',
    type: 'announcement',
    subject: 'Sujet {{projet.code}}',
    body: 'Bonjour {{projet.chef}} — {{projet.nom}}',
  });
  const rendered = await env.mgr.templates.render(custom.id, { projectId: env.project.id });
  assert.equal(rendered.subject, 'Sujet PRJ-2026-001');
  assert.match(rendered.text, /Bonjour Alex Exemple — Refonte du portail interne/);
  for (const bad of [
    { name: '', type: 'announcement', body: 'x' },
    { name: 'X', type: 'inconnu', body: 'x' },
    { name: 'X', type: 'announcement', body: '{{inconnue}}' },
    { name: 'X', type: 'announcement', body: '{{projet.budget.prevu}}' },
  ])
    await assert.rejects(env.mgr.templates.create(bad), env.rejects('E_VALIDATION'), JSON.stringify(bad));
  const v2 = await env.mgr.templates.update(custom.id, { body: 'Bonjour tous' });
  assert.equal(v2.version, 2);
  await env.mgr.templates.remove(custom.id);
  await assert.rejects(env.mgr.templates.get(custom.id), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.usr.templates.create({ name: 'X', type: 'announcement', body: 'x' }), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.usr.templates.seedStandard(), env.rejects('E_FORBIDDEN'));
  const preview = await env.mgr.templates.render(
    { body: '{{projet.nom}} {{#actions}}{{titre}}{{/actions}}', subject: '' },
    { projectId: env.project.id, extra: { actions: [{ titre: '<b>Action</b>' }] } },
  );
  assert.match(preview.text, /<b>Action<\/b>/, 'texte brut : aucune balise interprétée');
  assert.ok(env.sharedAudit().some((e) => e.action === 'communication.template.create'));
});

test('liens : un objet lié doit exister dans le projet ; navigation croisée depuis un risque', async () => {
  const env = await communicationEnv();
  const risk = await env.mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur',
    probability: 3,
    impact: 4,
    ownerId: env.manager.id,
  });
  const decision = await env.mgr.governance.decisions.create(env.project.id, { subject: 'Hébergeur' });
  const { milestone } = await env.mgr.planning.service.createMilestone(env.project.id, { name: 'Go', mode: 'manual', date: '2026-06-01' });
  const doc = await env.mgr.documents.service.create({ projectId: env.project.id, title: 'Charte', type: 'charter' });
  const comm = await env.mgr.communications.create(env.input());
  for (const link of [
    { type: 'risk', id: risk.id },
    { type: 'decision', id: decision.id },
    { type: 'milestone', id: milestone.id },
    { type: 'document', id: doc.id },
  ])
    await env.mgr.communications.link(comm.id, link);
  await assert.rejects(env.mgr.communications.link(comm.id, { type: 'risk', id: 'rsk_fantome' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.communications.link(comm.id, { type: 'risk', id: risk.id }), env.rejects('E_VALIDATION'), 'doublon');
  assert.equal((await env.usr.communications.get(comm.id)).linkedEntities.length, 4);
  assert.deepEqual(
    (await env.usr.communications.forEntity('risk', risk.id)).map((c) => c.id),
    [comm.id],
  );
  await env.mgr.communications.unlink(comm.id, { type: 'risk', id: risk.id });
  assert.equal((await env.usr.communications.forEntity('risk', risk.id)).length, 0);
  await validatedCommunication(env, { title: 'Pour tests de lien' });
});
