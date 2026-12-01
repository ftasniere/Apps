import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsEnv, rejects } from '../../helpers/settings-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { defaultLifecycle } from '../../../src/modules/settings/workflow-rules.js';

const mini = () => ({
  stages: [
    { code: 'conception', label: 'Conception' },
    { code: 'realisation', label: 'Réalisation' },
  ],
  statuses: [
    { code: 'idea', label: 'Idée', stage: 'conception', initial: true },
    { code: 'in_progress', label: 'En cours', stage: 'realisation' },
    { code: 'closed', label: 'Clôturé', stage: 'realisation', final: true },
  ],
  transitions: [
    { id: 'a', from: 'idea', to: 'in_progress', roles: ['manager', 'admin'] },
    { id: 'b', from: 'in_progress', to: 'closed', roles: ['admin'], requireReason: true },
  ],
});
const newProject = async (env, status = 'idea') =>
  (await env.as('manager').service.create(projectInput(env.manager.id, { status }))).project;
const activate = async (env, lifecycle) => {
  await env.admin_.workflows.saveDraft(lifecycle);
  return env.admin_.workflows.activate();
};

test('création d’un workflow : brouillon enregistré, validé puis activé (journalisé, version conservée)', async () => {
  const env = await settingsEnv();
  assert.equal(await env.admin_.workflows.getActive(), null, 'sans cycle de vie : transitions libres');
  await env.admin_.workflows.saveDraft(mini());
  assert.deepEqual((await env.admin_.workflows.validate()).problems, []);
  const { status, preview } = await env.admin_.workflows.activate();
  assert.equal(status, 'applied');
  assert.deepEqual(preview.lifecycle.statusesAdded.sort(), ['closed', 'idea', 'in_progress']);
  const active = await env.admin_.workflows.getActive();
  assert.deepEqual([active.state, active.version, active.transitions.length], ['active', 1, 2]);
  assert.deepEqual(
    env
      .sharedAudit()
      .map((e) => e.action)
      .filter((a) => a.startsWith('settings.lifecycle')),
    ['settings.lifecycle.save', 'settings.lifecycle.activate'],
  );
  assert.equal((await env.admin_.settings.listVersions()).length, 2);
});

test('un workflow invalide ne s’active pas : problèmes listés, rien d’actif', async () => {
  const env = await settingsEnv();
  const broken = mini();
  broken.transitions = [broken.transitions[0]]; // « En cours » devient une impasse
  await env.admin_.workflows.saveDraft(broken);
  const { problems } = await env.admin_.workflows.validate();
  assert.ok(problems.some((p) => /impasse/i.test(p)));
  await assert.rejects(env.admin_.workflows.activate(), rejects('E_VALIDATION'));
  assert.equal(await env.admin_.workflows.getActive(), null);
});

test('activation refusée si un projet est dans un statut absent du nouveau cycle de vie', async () => {
  const env = await settingsEnv();
  await newProject(env, 'paused');
  await env.admin_.workflows.saveDraft(mini());
  const { problems } = await env.admin_.workflows.validate();
  assert.ok(problems.some((p) => /paused/.test(p) && /projet/i.test(p)));
  await assert.rejects(env.admin_.workflows.activate(), rejects('E_VALIDATION'));
});

test('aperçu de l’activation : écarts avec le cycle de vie actif, aucune écriture', async () => {
  const env = await settingsEnv();
  await activate(env, mini());
  const next = mini();
  next.transitions.push({ id: 'c', from: 'in_progress', to: 'idea', roles: ['manager', 'admin'] });
  await env.admin_.workflows.saveDraft(next);
  const { status, preview } = await env.admin_.workflows.activate({ dryRun: true });
  assert.equal(status, 'preview');
  assert.deepEqual(preview.lifecycle.transitionsAdded, ['in_progress → idea']);
  assert.equal((await env.admin_.workflows.getActive()).version, 1);
});

test('transition valide appliquée, transition invalide refusée ; motif obligatoire ; rôle contrôlé', async () => {
  const env = await settingsEnv();
  await activate(env, mini());
  const project = await newProject(env);
  const svc = env.as('manager').service;
  await assert.rejects(
    svc.update(project.id, { status: 'closed' }),
    (e) => e.code === 'E_VALIDATION' && /transition non autorisée/i.test(e.message),
  );
  assert.equal((await svc.get(project.id)).status, 'idea');
  await svc.update(project.id, { status: 'in_progress' });
  assert.equal((await svc.get(project.id)).status, 'in_progress');
  await assert.rejects(svc.update(project.id, { status: 'closed' }), rejects('E_FORBIDDEN'));
  const admin = env.as('admin').service;
  await assert.rejects(admin.update(project.id, { status: 'closed' }), (e) => e.code === 'E_VALIDATION' && /motif/i.test(e.message));
  await admin.update(project.id, { status: 'closed', transitionReason: 'Livraison acceptée' });
  assert.equal((await admin.get(project.id)).status, 'closed');
  const entries = env.sharedAudit().filter((e) => e.action === 'project.transition');
  assert.deepEqual(
    entries.map((e) => [e.oldValue.status, e.newValue.status]),
    [
      ['idea', 'in_progress'],
      ['in_progress', 'closed'],
    ],
  );
  assert.equal(entries[1].reason, 'Livraison acceptée');
});

test('sans cycle de vie actif, les statuts restent libres (comportement historique) ; modifier un autre champ n’est jamais bloqué', async () => {
  const env = await settingsEnv();
  const project = await newProject(env);
  await env.as('manager').service.update(project.id, { status: 'closed' });
  await activate(env, mini());
  await env.as('manager').service.update(project.id, { progress: 30 });
});

test('approbation par rôle : demande, refus tant que non approuvée, approbation par l’Administrateur, usage unique', async () => {
  const env = await settingsEnv();
  const lc = mini();
  lc.transitions[0].approval = { roles: ['admin'] };
  await activate(env, lc);
  const project = await newProject(env);
  const svc = env.as('manager').service;
  await assert.rejects(
    svc.update(project.id, { status: 'in_progress' }),
    (e) => e.code === 'E_APPROVAL_REQUIRED' && /Administrateur|admin/i.test(e.message),
  );
  await assert.rejects(env.usr.workflows.requestApproval(project.id, 'in_progress', {}), rejects('E_FORBIDDEN'));
  const request = await env.mgr.workflows.requestApproval(project.id, 'in_progress', { reason: 'Budget validé' });
  assert.deepEqual([request.state, request.roles, request.from, request.to], ['pending', ['admin'], 'idea', 'in_progress']);
  await assert.rejects(
    env.mgr.workflows.requestApproval(project.id, 'in_progress', {}),
    rejects('E_VALIDATION'),
    'une seule demande en attente',
  );
  await assert.rejects(
    env.mgr.workflows.decideApproval(request.id, { decision: 'approved' }),
    rejects('E_FORBIDDEN'),
    'le Gestionnaire n’est pas approbateur',
  );
  await assert.rejects(svc.update(project.id, { status: 'in_progress' }), rejects('E_APPROVAL_REQUIRED'));
  const decided = await env.admin_.workflows.decideApproval(request.id, { decision: 'approved', comment: 'OK' });
  assert.equal(decided.state, 'approved');
  await svc.update(project.id, { status: 'in_progress' });
  assert.equal((await svc.get(project.id)).status, 'in_progress');
  assert.equal((await env.admin_.workflows.listApprovals({ projectId: project.id }))[0].state, 'consumed', 'approbation à usage unique');
  assert.deepEqual(
    env
      .sharedAudit()
      .map((e) => e.action)
      .filter((a) => a.startsWith('approval.')),
    ['approval.request', 'approval.decide'],
  );
});

test('approbation : l’Administrateur n’a pas besoin d’approbateur ; rejet motivé ; le demandeur ne peut pas décider', async () => {
  const env = await settingsEnv();
  const lc = mini();
  lc.transitions[0].approval = { roles: ['admin'] };
  await activate(env, lc);
  const p1 = await newProject(env);
  await env.as('admin').service.update(p1.id, { status: 'in_progress' });
  assert.equal((await env.as('admin').service.get(p1.id)).status, 'in_progress', 'demandeur déjà approbateur');
  await assert.rejects(env.admin_.workflows.requestApproval(p1.id, 'closed', {}), rejects('E_VALIDATION'), 'aucune approbation nécessaire');
  const p2 = (await env.as('manager').service.create(projectInput(env.manager.id, { code: 'PRJ-2026-002', status: 'idea' }))).project;
  const request = await env.mgr.workflows.requestApproval(p2.id, 'in_progress', {});
  await assert.rejects(
    env.admin_.workflows.decideApproval(request.id, { decision: 'rejected' }),
    rejects('E_VALIDATION'),
    'motif de rejet obligatoire',
  );
  const rejected = await env.admin_.workflows.decideApproval(request.id, { decision: 'rejected', comment: 'Budget insuffisant' });
  assert.equal(rejected.state, 'rejected');
  await assert.rejects(env.admin_.workflows.decideApproval(request.id, { decision: 'approved' }), rejects('E_VALIDATION'), 'déjà traitée');
  await assert.rejects(env.as('manager').service.update(p2.id, { status: 'in_progress' }), rejects('E_APPROVAL_REQUIRED'));
});

test('notifications : l’approbateur est prévenu de la demande, le demandeur de la décision ; règles modifiables', async () => {
  const env = await settingsEnv();
  const lc = mini();
  lc.transitions[0].approval = { roles: ['admin'] };
  await activate(env, lc);
  const project = await newProject(env);
  const request = await env.mgr.workflows.requestApproval(project.id, 'in_progress', {});
  const forAdmin = await env.admin_.notifications.listForCurrentUser();
  assert.deepEqual(
    forAdmin.map((n) => [n.event, n.read]),
    [['approval.requested', false]],
  );
  assert.equal((await env.mgr.notifications.listForCurrentUser()).length, 0);
  await env.admin_.notifications.markRead(forAdmin[0].id);
  assert.equal((await env.admin_.notifications.listForCurrentUser())[0].read, true);
  await env.admin_.workflows.decideApproval(request.id, { decision: 'approved' });
  assert.deepEqual(
    (await env.mgr.notifications.listForCurrentUser()).map((n) => n.event),
    ['approval.decided'],
  );
  await assert.rejects(env.mgr.notifications.saveRules([]), rejects('E_FORBIDDEN'));
  const rules = (await env.admin_.notifications.listRules()).map((r) => (r.event === 'approval.decided' ? { ...r, enabled: false } : r));
  await env.admin_.notifications.saveRules(rules);
  assert.ok(env.sharedAudit().some((e) => e.action === 'settings.notification.update'));
  const p2 = (await env.as('manager').service.create(projectInput(env.manager.id, { code: 'PRJ-2026-002', status: 'idea' }))).project;
  const r2 = await env.mgr.workflows.requestApproval(p2.id, 'in_progress', {});
  await env.admin_.workflows.decideApproval(r2.id, { decision: 'approved' });
  assert.equal((await env.mgr.notifications.listForCurrentUser()).length, 1, 'règle désactivée : plus de notification');
});

test('permissions : seul l’Administrateur définit et active un workflow', async () => {
  const env = await settingsEnv();
  for (const who of [env.mgr, env.usr]) {
    await assert.rejects(who.workflows.saveDraft(mini()), rejects('E_FORBIDDEN'));
    await assert.rejects(who.workflows.activate(), rejects('E_FORBIDDEN'));
    await assert.rejects(who.workflows.deactivate(), rejects('E_FORBIDDEN'));
  }
  assert.equal(await env.usr.workflows.getActive(), null, 'lecture ouverte');
});

test('cycle de vie recommandé : chargé comme brouillon, valide, activable', async () => {
  const env = await settingsEnv();
  assert.deepEqual(await env.admin_.workflows.loadRecommended(), defaultLifecycle());
  await env.admin_.workflows.saveDraft(await env.admin_.workflows.loadRecommended());
  assert.deepEqual((await env.admin_.workflows.validate()).problems, []);
  await env.admin_.workflows.activate();
  const project = await newProject(env);
  const svc = env.as('manager').service;
  await svc.update(project.id, { status: 'study' });
  await svc.update(project.id, { status: 'validation' });
  await assert.rejects(svc.update(project.id, { status: 'launched' }), rejects('E_APPROVAL_REQUIRED'));
  await env.as('admin').service.update(project.id, { status: 'launched' });
});
