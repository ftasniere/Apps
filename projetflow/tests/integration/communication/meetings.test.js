import { test } from 'node:test';
import assert from 'node:assert/strict';
import { communicationEnv } from '../../helpers/communication-env.js';

const meeting = (env, extra = {}) => ({
  projectId: env.project.id,
  type: 'steering',
  title: 'Comité de pilotage n°1',
  scheduledAt: '2026-04-02T09:30:00Z',
  duration: 90,
  location: 'Salle Atlas',
  organizerId: env.manager.id,
  secretaryId: env.sponsor.id,
  participants: [env.manager.id, env.sponsor.id],
  agenda: [{ title: 'Avancement' }, { title: 'Risques' }],
  ...extra,
});

test('création : date, animateur et ordre du jour obligatoires ; type et personnes contrôlés ; participants ≠ absents', async () => {
  const env = await communicationEnv();
  for (const bad of [
    { scheduledAt: '2026-04-02' },
    { organizerId: undefined },
    { organizerId: 'res_fantome' },
    { agenda: [] },
    { agenda: [{ title: ' ' }] },
    { type: 'soirée' },
    { title: '' },
    { duration: 0 },
    { meetingUrl: 'javascript:alert(1)' },
    { absentees: [env.manager.id] },
    { participants: ['res_fantome'] },
  ])
    await assert.rejects(env.mgr.meetings.create(meeting(env, bad)), env.rejects('E_VALIDATION'), JSON.stringify(bad));
  const created = await env.mgr.meetings.create(meeting(env, { meetingUrl: 'https://teams.microsoft.com/l/meetup-join/x' }));
  assert.equal(created.status, 'planned');
  assert.equal(created.agenda.length, 2);
  assert.ok(created.agenda.every((a) => a.id));
  assert.ok(env.sharedAudit().some((e) => e.action === 'communication.meeting.create'));
});

test('actions : responsable et échéance obligatoires ; une action devient une tâche du planning, une décision devient une décision de gouvernance', async () => {
  const env = await communicationEnv();
  const m = await env.mgr.meetings.create(meeting(env));
  await assert.rejects(env.mgr.meetings.addAction(m.id, { title: 'Sans responsable', dueDate: '2026-04-30' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.meetings.addAction(m.id, { title: 'Sans échéance', ownerId: env.manager.id }), env.rejects('E_VALIDATION'));
  await assert.rejects(
    env.mgr.meetings.addAction(m.id, { title: 'Échéance fausse', ownerId: env.manager.id, dueDate: '2026-02-31' }),
    env.rejects('E_VALIDATION'),
  );
  const action = await env.mgr.meetings.addAction(m.id, { title: 'Préparer la recette', ownerId: env.manager.id, dueDate: '2026-04-30' });
  assert.equal(action.status, 'open');
  const task = await env.mgr.meetings.actionToTask(m.id, action.id);
  assert.equal(task.name, 'Préparer la recette');
  assert.equal(task.assigneeId, env.manager.id);
  await assert.rejects(env.mgr.meetings.actionToTask(m.id, action.id), env.rejects('E_VALIDATION'), 'une seule tâche par action');
  assert.equal((await env.mgr.meetings.get(m.id)).actions[0].taskId, task.id);
  const updated = await env.mgr.meetings.update(m.id, { decisions: [{ subject: 'Retenir l’hébergeur A' }] });
  const decision = await env.mgr.meetings.decisionToGovernance(m.id, updated.decisions[0].id);
  assert.equal(decision.subject, 'Retenir l’hébergeur A');
  assert.equal((await env.mgr.governance.decisions.list(env.project.id)).length, 1);
  await assert.rejects(env.mgr.meetings.decisionToGovernance(m.id, updated.decisions[0].id), env.rejects('E_VALIDATION'));
  const done = await env.mgr.meetings.updateAction(m.id, action.id, { status: 'done' });
  assert.equal(done.status, 'done');
  await assert.rejects(env.mgr.meetings.updateAction(m.id, 'mac_absente', { status: 'done' }), env.rejects('E_NOT_FOUND'));
});

test('compte rendu : généré depuis le modèle standard ou un modèle choisi, texte brut, enregistrable comme document', async () => {
  const env = await communicationEnv();
  const m = await env.mgr.meetings.create(
    meeting(env, {
      title: 'Revue <b>du</b> projet',
      absentees: [],
      topics: [{ title: 'Avancement', notes: 'Conforme au planning' }],
      decisions: [{ subject: 'Valider la phase 1', status: 'Approuvée' }],
      actions: [{ title: 'Diffuser le compte rendu', ownerId: env.manager.id, dueDate: '2026-04-09' }],
    }),
  );
  const withMinutes = await env.mgr.meetings.generateMinutes(m.id);
  const text = withMinutes.minutes.content;
  assert.match(text, /# Compte rendu — Revue <b>du<\/b> projet/, 'titre conservé comme texte');
  assert.match(text, /Alex Exemple \(Présent\)/);
  assert.match(text, /- Avancement : Conforme au planning/);
  assert.match(text, /- Valider la phase 1 \(Approuvée, 02\/04\/2026\)/);
  assert.match(text, /Diffuser le compte rendu — Alex Exemple, avant le 09\/04\/2026/);
  assert.match(text, /Lieu : Salle Atlas/);
  await env.mgr.templates.create({ name: 'Mon CR', type: 'minutes', body: 'CR {{reunion.titre}} — {{projet.code}}' });
  assert.match(
    (await env.mgr.meetings.generateMinutes(m.id)).minutes.content,
    /^CR Revue <b>du<\/b> projet — PRJ-2026-001$/,
    'le modèle du projet prime',
  );
  await assert.rejects(env.mgr.meetings.generateMinutes(m.id, { templateId: 'mtp_absent' }), env.rejects('E_NOT_FOUND'));
  const doc = await env.mgr.meetings.saveMinutesAsDocument(m.id);
  assert.equal(doc.type, 'minutes');
  assert.equal(doc.status, 'draft');
  assert.match(doc.indexedText, /^CR Revue/);
  assert.equal((await env.mgr.meetings.get(m.id)).minutes.documentId, doc.id);
  await assert.rejects(env.mgr.meetings.saveMinutesAsDocument(m.id), env.rejects('E_VALIDATION'));
  assert.ok(env.sharedAudit().some((e) => e.action === 'communication.meeting.minutes'));
  const other = await env.mgr.meetings.create(meeting(env, { title: 'Sans CR' }));
  await assert.rejects(env.mgr.meetings.saveMinutesAsDocument(other.id), env.rejects('E_VALIDATION'), 'générer d’abord');
});

test('annulation avec motif, réunion tenue, listes à venir et actions en retard, permissions', async () => {
  const env = await communicationEnv();
  const past = await env.mgr.meetings.create(
    meeting(env, {
      title: 'Passée',
      scheduledAt: '2020-01-01T09:00:00Z',
      actions: [{ title: 'En retard', ownerId: env.manager.id, dueDate: '2020-02-01' }],
    }),
  );
  const future = await env.mgr.meetings.create(meeting(env, { title: 'Future', scheduledAt: '2099-01-01T09:00:00Z' }));
  assert.deepEqual(
    (await env.usr.meetings.upcoming()).map((m) => m.id),
    [future.id],
  );
  assert.deepEqual(
    (await env.usr.meetings.overdueActions()).map((a) => a.title),
    ['En retard'],
  );
  await assert.rejects(env.mgr.meetings.cancel(future.id, ' '), env.rejects('E_VALIDATION'));
  await env.mgr.meetings.cancel(future.id, 'Report à la semaine suivante');
  assert.equal((await env.usr.meetings.upcoming()).length, 0);
  await assert.rejects(env.mgr.meetings.update(future.id, { title: 'x' }), env.rejects('E_VALIDATION'), 'annulée : plus modifiable');
  await assert.rejects(env.mgr.meetings.generateMinutes(future.id), env.rejects('E_VALIDATION'));
  assert.equal((await env.mgr.meetings.markHeld(past.id)).status, 'held');
  assert.equal((await env.usr.meetings.list({ filters: { statuses: ['held'] } })).total, 1);
  for (const attempt of [
    () => env.usr.meetings.create(meeting(env)),
    () => env.usr.meetings.update(past.id, { title: 'x' }),
    () => env.usr.meetings.cancel(past.id, 'x'),
    () => env.usr.meetings.generateMinutes(past.id),
  ])
    await assert.rejects(attempt(), env.rejects('E_FORBIDDEN'));
});
