import { test } from 'node:test';
import assert from 'node:assert/strict';
import { communicationEnv, validatedCommunication } from '../../helpers/communication-env.js';

test('création : minimum requis (objet, type, audience, canal), brouillon, responsable par défaut, journal', async () => {
  const env = await communicationEnv();
  for (const [field, value] of [
    ['title', ''],
    ['type', 'inconnu'],
    ['audience', ''],
    ['channel', 'pigeon'],
  ])
    await assert.rejects(env.mgr.communications.create(env.input({ [field]: value })), env.rejects('E_VALIDATION'), field);
  const created = await env.mgr.communications.create(env.input());
  assert.equal(created.status, 'draft');
  assert.equal(created.validation, null);
  assert.equal(created.diffusion, null);
  const stored = env.disk('communication.json').communications;
  assert.equal(stored.length, 1);
  assert.deepEqual(
    stored[0].audit.map((a) => a.action),
    ['communication.create'],
  );
  assert.ok(env.sharedAudit().some((e) => e.action === 'communication.create'));
  await assert.rejects(env.mgr.communications.create(env.input({ projectId: 'prj_absent' })), env.rejects('E_NOT_FOUND'));
});

test('modification : pièces jointes sûres, destinataires connus et sans doublon, liens contrôlés, durée de récurrence', async () => {
  const env = await communicationEnv();
  const doc = await env.mgr.communications.create(env.input());
  await assert.rejects(
    env.mgr.communications.update(doc.id, { attachments: [{ name: 'x', link: 'javascript:alert(1)' }] }),
    env.rejects('E_VALIDATION'),
  );
  await assert.rejects(env.mgr.communications.update(doc.id, { stakeholders: ['stk_inconnu'] }), env.rejects('E_VALIDATION'));
  await assert.rejects(
    env.mgr.communications.update(doc.id, { linkedEntities: [{ type: 'risk', id: 'rsk_fantome' }] }),
    env.rejects('E_VALIDATION'),
  );
  await assert.rejects(env.mgr.communications.update(doc.id, { recurrence: { frequency: 'quotidienne' } }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.communications.update(doc.id, { content: 'x'.repeat(20_001) }), env.rejects('E_VALIDATION'));
  const person = await env.mgr.stakeholders.create(env.people());
  await assert.rejects(env.mgr.communications.update(doc.id, { stakeholders: [person.id, person.id] }), env.rejects('E_VALIDATION'));
  const ok = await env.mgr.communications.update(doc.id, {
    stakeholders: [person.id],
    attachments: [{ name: 'Présentation', link: 'https://contoso.sharepoint.com/x.pptx' }],
    recurrence: { frequency: 'monthly', until: '2026-12-31' },
  });
  assert.deepEqual(ok.stakeholders, [person.id]);
});

test('cycle : soumission (validateur et message requis), validation, refus avec commentaire obligatoire', async () => {
  const env = await communicationEnv();
  const comm = await env.mgr.communications.create(env.input({ approverId: undefined }));
  await assert.rejects(env.mgr.communications.submit(comm.id), env.rejects('E_VALIDATION'), 'sans validateur');
  await env.mgr.communications.update(comm.id, { approverId: env.sponsor.id, content: '' });
  await assert.rejects(env.mgr.communications.submit(comm.id), env.rejects('E_VALIDATION'), 'sans message');
  await env.mgr.communications.update(comm.id, { content: 'Texte.' });
  const submitted = await env.mgr.communications.submit(comm.id);
  assert.equal(submitted.status, 'in_review');
  await assert.rejects(env.mgr.communications.submit(comm.id), env.rejects('E_VALIDATION'), 'déjà soumise');
  await assert.rejects(
    env.adm.communications.validate(comm.id, { decision: 'rejected' }),
    env.rejects('E_VALIDATION'),
    'refus sans commentaire',
  );
  const rejected = await env.adm.communications.validate(comm.id, { decision: 'rejected', comment: 'Reformuler' });
  assert.equal(rejected.status, 'draft');
  assert.equal(rejected.validation.decision, 'rejected');
  await env.mgr.communications.submit(comm.id);
  const approved = await env.adm.communications.validate(comm.id, { decision: 'approved' });
  assert.equal(approved.status, 'validated');
  assert.match(approved.validation.fingerprint, /^sha256:[0-9a-f]{64}$/);
  const actions = env.sharedAudit().map((e) => e.action);
  for (const a of ['communication.submit', 'communication.reject', 'communication.validate']) assert.ok(actions.includes(a), a);
});

test('l’auteur ne valide pas lui-même (sauf Administrateur, avec motif) ; le validateur lié à un compte est le seul à décider', async () => {
  const env = await communicationEnv();
  const comm = await env.mgr.communications.create(env.input());
  await env.mgr.communications.submit(comm.id);
  await assert.rejects(
    env.mgr.communications.validate(comm.id, { decision: 'approved' }),
    env.rejects('E_FORBIDDEN'),
    'auteur gestionnaire',
  );
  // L'Administrateur est ici un autre utilisateur que l'auteur : il valide sans motif.
  assert.equal((await env.adm.communications.validate(comm.id, { decision: 'approved' })).validation.waiver, false);
  // Auteur = Administrateur : motif obligatoire, dérogation journalisée.
  const own = await env.adm.communications.create(env.input({ title: 'Mon propre message' }));
  await env.adm.communications.submit(own.id);
  await assert.rejects(env.adm.communications.validate(own.id, { decision: 'approved' }), env.rejects('E_VALIDATION'));
  const waived = await env.adm.communications.validate(own.id, { decision: 'approved', comment: 'Urgence' });
  assert.equal(waived.validation.waiver, true);
  // Compte lié : seul le compte du validateur (ou un Administrateur) décide.
  await env.admin.service.linkResourceAccount(env.sponsor.id, 'sponsor.exemple');
  const third = await env.adm.communications.create(env.input({ title: 'Autre message' }));
  await env.adm.communications.submit(third.id);
  await assert.rejects(env.mgr.communications.validate(third.id, { decision: 'approved' }), env.rejects('E_FORBIDDEN'));
});

test('aucune diffusion sans validation explicite, sans confirmation, ni si le contenu a changé depuis la validation', async () => {
  const env = await communicationEnv();
  const draft = await env.mgr.communications.create(env.input());
  await assert.rejects(env.mgr.communications.send(draft.id, { confirm: true }), env.rejects('E_VALIDATION'), 'brouillon');
  await env.mgr.communications.submit(draft.id);
  await assert.rejects(env.mgr.communications.send(draft.id, { confirm: true }), env.rejects('E_VALIDATION'), 'en revue');
  const validated = await env.adm.communications.validate(draft.id, { decision: 'approved' });
  await assert.rejects(env.mgr.communications.send(validated.id), env.rejects('E_VALIDATION'), 'sans confirmation');
  await assert.rejects(
    env.mgr.communications.send(validated.id, { confirm: 'oui' }),
    env.rejects('E_VALIDATION'),
    'confirmation non booléenne',
  );
  assert.equal((await env.mgr.communications.get(validated.id)).status, 'validated', 'aucun effet de bord des refus');
  // Contenu modifié après validation : la validation est annulée, l'envoi impossible.
  const edited = await env.mgr.communications.update(validated.id, { content: 'Texte différent' });
  assert.equal(edited.status, 'draft');
  assert.equal(edited.validation, null);
  await assert.rejects(env.mgr.communications.send(validated.id, { confirm: true }), env.rejects('E_VALIDATION'));
  // Falsification directe du fichier (contenu changé sans repasser par le service) : l'empreinte l'emporte.
  const again = await validatedCommunication(env, { title: 'Second message' });
  const file = env.disk('communication.json');
  const tampered = file.communications.find((c) => c.id === again.id);
  tampered.content = 'Contenu falsifié dans le fichier';
  env.mockFs.setFile(env.root, 'communication.json', JSON.stringify(file));
  await env.engine.refresh?.();
  await assert.rejects(
    env.mgr.communications.send(again.id, { confirm: true }),
    (e) => e.code === 'E_VALIDATION' && /contenu a changé depuis la validation/.test(e.message),
  );
  assert.equal(env.disk('communication.json').communications.find((c) => c.id === again.id).status, 'validated');
});

test('diffusion confirmée : statut « envoyé », diffusion préparée et simulée, lien de messagerie, journal, plus modifiable', async () => {
  const env = await communicationEnv();
  const person = await env.mgr.stakeholders.create(env.people());
  const ok = await validatedCommunication(env, { stakeholders: [person.id], title: 'Annonce & suite' });
  const { communication, delivery } = await env.mgr.communications.send(ok.id, {
    confirm: true,
    note: 'Envoi par la chargée de communication',
  });
  assert.equal(communication.status, 'sent');
  assert.ok(communication.sentAt);
  assert.equal(communication.diffusion.simulated, true);
  assert.deepEqual(communication.diffusion.recipients, [person.id]);
  assert.equal(communication.diffusion.fingerprint, ok.validation.fingerprint);
  assert.equal(delivery.mode, 'mailto');
  assert.ok(delivery.mailto.startsWith('mailto:?subject='));
  assert.deepEqual(delivery.recipients, ['camille.client@exemple.test']);
  await assert.rejects(env.mgr.communications.update(ok.id, { title: 'Nouveau titre' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.communications.send(ok.id, { confirm: true }), env.rejects('E_VALIDATION'), 'déjà envoyée');
  assert.ok(env.sharedAudit().some((e) => e.action === 'communication.send'));
  const archived = await env.mgr.communications.archive(ok.id);
  assert.equal(archived.status, 'archived');
  await assert.rejects(env.mgr.communications.archive(ok.id), env.rejects('E_VALIDATION'));
});

test('programmation : seulement depuis « validé », date obligatoire, déprogrammation, envoi depuis « programmé »', async () => {
  const env = await communicationEnv();
  const draft = await env.mgr.communications.create(env.input());
  await assert.rejects(env.mgr.communications.schedule(draft.id, { scheduledAt: '2026-05-01T09:00:00Z' }), env.rejects('E_VALIDATION'));
  const validated = await validatedCommunication(env, { title: 'À programmer' });
  await assert.rejects(env.mgr.communications.schedule(validated.id, {}), env.rejects('E_VALIDATION'));
  const scheduled = await env.mgr.communications.schedule(validated.id, { scheduledAt: '2026-05-01T09:00:00Z' });
  assert.equal(scheduled.status, 'scheduled');
  assert.equal((await env.mgr.communications.unschedule(validated.id)).status, 'validated');
  await env.mgr.communications.schedule(validated.id, { scheduledAt: '2026-05-01T09:00:00Z' });
  assert.equal((await env.mgr.communications.send(validated.id, { confirm: true })).communication.status, 'sent');
});

test('indicateurs : prévues, réalisées, en retard, en attente de validation ; recherche et filtres', async () => {
  const env = await communicationEnv();
  await env.mgr.communications.create(env.input({ title: 'Passée', scheduledAt: '2020-01-01T09:00:00Z' }));
  const review = await env.mgr.communications.create(env.input({ title: 'Échéancier détaillé', channel: 'teams' }));
  await env.mgr.communications.submit(review.id);
  const sent = await validatedCommunication(env, { title: 'Déjà envoyée' });
  await env.mgr.communications.send(sent.id, { confirm: true });
  assert.deepEqual(await env.usr.communications.indicators(env.project.id), {
    planned: 2,
    done: 1,
    late: 1,
    awaitingValidation: 1,
    total: 3,
  });
  const found = await env.usr.communications.list({ text: 'ECHEANCIER' });
  assert.deepEqual(
    found.items.map((c) => c.title),
    ['Échéancier détaillé'],
    'recherche sans accent ni casse',
  );
  assert.equal((await env.usr.communications.list({ filters: { late: true } })).total, 1);
  assert.equal((await env.usr.communications.list({ filters: { statuses: ['sent'] } })).total, 1);
  assert.equal((await env.usr.communications.list({ filters: { channels: ['teams'] } })).total, 1);
});

test('permissions : lecture pour tous, écriture et validation réservées au Gestionnaire et à l’Administrateur', async () => {
  const env = await communicationEnv();
  const comm = await env.mgr.communications.create(env.input());
  assert.equal((await env.usr.communications.get(comm.id)).id, comm.id);
  for (const attempt of [
    () => env.usr.communications.create(env.input()),
    () => env.usr.communications.update(comm.id, { title: 'x' }),
    () => env.usr.communications.submit(comm.id),
    () => env.usr.communications.validate(comm.id, { decision: 'approved' }),
    () => env.usr.communications.send(comm.id, { confirm: true }),
    () => env.usr.communications.schedule(comm.id, { scheduledAt: '2026-05-01' }),
    () => env.usr.communications.archive(comm.id),
    () => env.mgr.communications.saveSettings({ stakeholderThreshold: 4 }),
  ])
    await assert.rejects(attempt(), env.rejects('E_FORBIDDEN'));
  const saved = await env.adm.communications.saveSettings({ stakeholderThreshold: 4 });
  assert.equal(saved.stakeholderThreshold, 4);
  await assert.rejects(env.adm.communications.saveSettings({ stakeholderThreshold: 9 }), env.rejects('E_VALIDATION'));
});

test('un projet réservé aux gestionnaires reste invisible : ses communications aussi', async () => {
  const env = await communicationEnv();
  const { project: secret } = await env.mgr.projects.service.create({
    ...(await import('../../helpers/project-fixtures.js')).projectInput(env.manager.id, {
      code: 'PRJ-2026-002',
      name: 'Projet réservé',
      visibility: 'managers',
    }),
  });
  const comm = await env.mgr.communications.create(env.input({ projectId: secret.id, title: 'Note secrète' }));
  assert.equal(
    (await env.usr.communications.list({})).items.some((c) => c.id === comm.id),
    false,
  );
  await assert.rejects(env.usr.communications.get(comm.id), env.rejects('E_NOT_FOUND'));
  assert.equal(
    (await env.mgr.communications.list({})).items.some((c) => c.id === comm.id),
    true,
  );
});

test('couverture et décisions à communiquer : calculées, une communication liée retire la décision de la liste', async () => {
  const env = await communicationEnv();
  assert.equal((await env.usr.communications.coverage(env.project.id)).rate, null, 'aucune partie prenante : pas de taux');
  const a = await env.mgr.stakeholders.create(env.people({ name: 'Informée', communicationFrequency: 'monthly' }));
  await env.mgr.stakeholders.create(env.people({ name: 'Oubliée', communicationFrequency: 'monthly' }));
  await env.mgr.stakeholders.create(env.people({ name: 'Cachée', confidential: true }));
  const ok = await validatedCommunication(env, { stakeholders: [a.id] });
  await env.mgr.communications.send(ok.id, { confirm: true });
  const asManager = await env.mgr.communications.coverage(env.project.id);
  assert.deepEqual([asManager.covered, asManager.total, asManager.rate], [1, 3, 33]);
  const asUser = await env.usr.communications.coverage(env.project.id);
  assert.deepEqual(
    [asUser.covered, asUser.total, asUser.rate],
    [1, 2, 50],
    'la fiche confidentielle n’entre pas dans le calcul d’un Utilisateur',
  );
  const decision = await env.mgr.governance.decisions.create(env.project.id, { subject: 'Hébergeur' });
  assert.deepEqual(
    (await env.mgr.communications.decisionsToCommunicate()).map((d) => d.id),
    [],
    'en attente : pas encore à communiquer',
  );
  await env.mgr.governance.decisions.decide(env.project.id, decision.id, {
    outcome: 'approved',
    decidedById: env.manager.id,
    date: '2026-03-10',
    text: 'OK',
  });
  assert.deepEqual(
    (await env.mgr.communications.decisionsToCommunicate(env.project.id)).map((d) => d.id),
    [decision.id],
  );
  const comm = await env.mgr.communications.create(env.input({ type: 'decision', title: 'Hébergeur retenu' }));
  await env.mgr.communications.link(comm.id, { type: 'decision', id: decision.id });
  assert.deepEqual(await env.mgr.communications.decisionsToCommunicate(env.project.id), []);
});

test('recherche par termes : tous les mots doivent figurer, dans n’importe quel ordre, sans accent ni casse', async () => {
  const env = await communicationEnv();
  await env.mgr.communications.create(env.input({ title: 'Échéancier du lot réseau', content: 'Déploiement des commutateurs' }));
  await env.mgr.communications.create(env.input({ title: 'Échéancier du lot applicatif', content: 'Recette utilisateur' }));
  const titles = async (text) => (await env.usr.communications.list({ text })).items.map((c) => c.title);
  assert.deepEqual(await titles('reseau echeancier'), ['Échéancier du lot réseau']);
  assert.deepEqual(await titles('LOT commutateurs'), ['Échéancier du lot réseau'], 'terme présent dans le contenu');
  assert.equal((await titles('echeancier')).length, 2);
  assert.deepEqual(await titles('echeancier inexistant'), [], 'un terme absent exclut la communication');
  assert.equal((await titles('   ')).length, 2, 'texte blanc : aucun filtre');
});
