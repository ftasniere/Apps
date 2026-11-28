import { test } from 'node:test';
import assert from 'node:assert/strict';
import { governanceEnv, riskInput, actionInput } from '../../helpers/governance-env.js';
import { FULL_EVALUATION } from '../../helpers/governance-fixtures.js';

const rejectsWith = (code) => (e) => e.code === code;

test('risque : cotation calculée, niveau dérivé, persistance, journal partagé avec le projet', async () => {
  const env = await governanceEnv();
  const risk = await env.gov.risks.create(env.project.id, riskInput(env.manager.id));
  assert.equal(risk.criticality, 12);
  const [listed] = await env.gov.risks.list(env.project.id);
  assert.equal(listed.level.code, 'high');
  assert.equal(env.disk('risks.json').risks.length, 1);
  const entry = env.sharedAudit().find((e) => e.action === 'risk.create');
  assert.deepEqual([entry.projectId, entry.objectId], [env.project.id, risk.id]);
});

test('droits : l’Utilisateur lit mais ne modifie rien ; refus avant toute écriture', async () => {
  const env = await governanceEnv();
  const risk = await env.gov.risks.create(env.project.id, riskInput(env.manager.id));
  const user = env.governance('user');
  assert.equal((await user.risks.list(env.project.id)).length, 1);
  await assert.rejects(user.risks.create(env.project.id, riskInput(env.manager.id)), rejectsWith('E_FORBIDDEN'));
  await assert.rejects(user.risks.update(env.project.id, risk.id, { title: 'x' }), rejectsWith('E_FORBIDDEN'));
  await assert.rejects(user.decisions.create(env.project.id, { subject: 'x' }), rejectsWith('E_FORBIDDEN'));
  await assert.rejects(user.alerts.acknowledge('k', { reason: 'x' }), () => true);
  assert.equal(env.disk('risks.json').risks.length, 1);
});

test('risque clos : consultable, plus modifiable ; réouverture motivée et journalisée', async () => {
  const env = await governanceEnv();
  const { id } = await env.gov.risks.create(env.project.id, riskInput(env.manager.id));
  await assert.rejects(env.gov.risks.close(env.project.id, id, ' '), rejectsWith('E_VALIDATION'));
  await env.gov.risks.close(env.project.id, id, 'Risque écarté');
  assert.equal((await env.gov.risks.list(env.project.id, { includeClosed: false })).length, 0);
  assert.equal((await env.gov.risks.get(env.project.id, id)).status, 'closed');
  await assert.rejects(env.gov.risks.update(env.project.id, id, { title: 'Autre' }), rejectsWith('E_VALIDATION'));
  await assert.rejects(env.gov.risks.reopen(env.project.id, id, ''), rejectsWith('E_VALIDATION'));
  await env.gov.risks.reopen(env.project.id, id, 'Le risque est réapparu');
  assert.equal((await env.gov.risks.get(env.project.id, id)).status, 'open');
  assert.deepEqual(
    env
      .sharedAudit()
      .map((e) => e.action)
      .filter((a) => a.startsWith('risk.')),
    ['risk.create', 'risk.close', 'risk.reopen'],
  );
});

test('action : responsable et échéance obligatoires, journalisées', async () => {
  const env = await governanceEnv();
  const { id } = await env.gov.risks.create(env.project.id, riskInput(env.manager.id));
  await assert.rejects(env.gov.risks.addAction(env.project.id, id, actionInput(undefined)), rejectsWith('E_VALIDATION'));
  await assert.rejects(
    env.gov.risks.addAction(env.project.id, id, actionInput(env.manager.id, { dueDate: undefined })),
    rejectsWith('E_VALIDATION'),
  );
  const action = await env.gov.risks.addAction(env.project.id, id, actionInput(env.manager.id));
  await env.gov.risks.updateAction(env.project.id, id, action.id, { status: 'done' });
  const [flat] = await env.gov.risks.listActions(env.project.id);
  assert.deepEqual([flat.status, flat.riskId], ['done', id]);
  assert.ok(env.sharedAudit().some((e) => e.action === 'riskaction.update'));
});

test('matrice paramétrable : l’Administrateur seul ; réduire l’échelle refusé si des risques l’utilisent', async () => {
  const env = await governanceEnv();
  await env.gov.risks.create(env.project.id, riskInput(env.manager.id, { probability: 5, impact: 5 }));
  const current = await env.gov.settings.get();
  await assert.rejects(env.gov.settings.save(current), rejectsWith('E_FORBIDDEN'));
  const smaller = { ...current, probability: current.probability.slice(0, 3) };
  await assert.rejects(env.adminGov.settings.save(smaller), rejectsWith('E_VALIDATION'));
  const stricter = { ...current, alertLevel: 'high' };
  await env.adminGov.settings.save(stricter);
  assert.equal((await env.gov.settings.get()).alertLevel, 'high');
  assert.ok(env.sharedAudit().some((e) => e.action === 'governance.settings.update'));
});

test('le seuil des indicateurs du portefeuille suit la configuration de la matrice', async () => {
  const env = await governanceEnv();
  await env.gov.risks.create(env.project.id, riskInput(env.manager.id, { probability: 2, impact: 5 }));
  assert.equal((await env.as('manager').service.kpis()).criticalRisks, 0);
  await env.adminGov.settings.save({ ...(await env.gov.settings.get()), alertLevel: 'high' });
  assert.equal((await env.as('manager').service.kpis()).criticalRisks, 1);
});

test('décision : approuvée ⇒ immuable ; nouvelle version chaînée ; ancienne figée', async () => {
  const env = await governanceEnv();
  const d = await env.gov.decisions.create(env.project.id, { subject: 'Choix du fournisseur', options: [{ label: 'A' }, { label: 'B' }] });
  await assert.rejects(env.gov.decisions.decide(env.project.id, d.id, { outcome: 'approved', text: 'A' }), rejectsWith('E_VALIDATION'));
  const decided = await env.gov.decisions.decide(env.project.id, d.id, {
    outcome: 'approved',
    text: 'Option A retenue',
    decidedById: env.sponsor.id,
    chosenOptionId: d.options[0].id,
  });
  assert.equal(decided.status, 'approved');
  await assert.rejects(env.gov.decisions.update(env.project.id, d.id, { subject: 'Autre' }), rejectsWith('E_LOCKED'));
  await assert.rejects(
    env.gov.decisions.decide(env.project.id, d.id, { outcome: 'rejected', text: 'x', decidedById: env.sponsor.id }),
    rejectsWith('E_LOCKED'),
  );
  await assert.rejects(env.gov.decisions.remove(env.project.id, d.id), rejectsWith('E_LOCKED'));
  const v2 = await env.gov.decisions.newVersion(env.project.id, d.id);
  assert.deepEqual([v2.version, v2.status, v2.previousId, v2.rootId], [2, 'pending', d.id, d.id]);
  await assert.rejects(env.gov.decisions.newVersion(env.project.id, d.id), rejectsWith('E_VALIDATION'));
  const stored = env.disk('decisions.json').decisions;
  const old = stored.find((x) => x.id === d.id);
  assert.deepEqual([old.supersededById, old.outcome, old.subject], [v2.id, 'Option A retenue', 'Choix du fournisseur']);
  assert.deepEqual(
    (await env.gov.decisions.history(env.project.id, v2.id)).map((x) => x.version),
    [1, 2],
  );
});

test('décision reportée : reste modifiable ; l’Utilisateur ne peut pas décider', async () => {
  const env = await governanceEnv();
  const d = await env.gov.decisions.create(env.project.id, { subject: 'Choix' });
  await assert.rejects(env.governance('user').decisions.decide(env.project.id, d.id, { outcome: 'approved' }), rejectsWith('E_FORBIDDEN'));
  await env.gov.decisions.decide(env.project.id, d.id, { outcome: 'deferred', text: 'Plus d’informations', deferredUntil: '2026-04-01' });
  const updated = await env.gov.decisions.update(env.project.id, d.id, { subject: 'Choix du site' });
  assert.equal(updated.subject, 'Choix du site');
});

test('demande de changement : évaluation obligatoire avant décision ; la décision liée est créée dans la même écriture', async () => {
  const env = await governanceEnv();
  const c = await env.gov.changes.create(env.project.id, { title: 'Ajouter un export', requestedById: env.manager.id });
  await assert.rejects(
    env.gov.changes.decide(env.project.id, c.id, { outcome: 'approved', text: 'ok', decidedById: env.sponsor.id }),
    rejectsWith('E_VALIDATION'),
  );
  await env.gov.changes.submit(env.project.id, c.id);
  await assert.rejects(
    env.gov.changes.decide(env.project.id, c.id, { outcome: 'approved', text: 'ok', decidedById: env.sponsor.id }),
    rejectsWith('E_VALIDATION'),
  );
  await assert.rejects(
    env.gov.changes.evaluate(env.project.id, c.id, { scope: { level: 'low', description: 'x' } }),
    rejectsWith('E_VALIDATION'),
  );
  await env.gov.changes.evaluate(env.project.id, c.id, FULL_EVALUATION);
  const before = env.disk('decisions.json').revision;
  const { change, decision } = await env.gov.changes.decide(env.project.id, c.id, {
    outcome: 'approved',
    text: 'Validé en comité',
    decidedById: env.sponsor.id,
  });
  assert.deepEqual(
    [change.status, change.decisionId, decision.changeRequestId, decision.status],
    ['approved', decision.id, c.id, 'approved'],
  );
  assert.equal(env.disk('decisions.json').revision, before + 1, 'une seule écriture');
  await assert.rejects(env.gov.changes.update(env.project.id, c.id, { title: 'x' }), rejectsWith('E_VALIDATION'));
  assert.deepEqual(
    env
      .sharedAudit()
      .map((e) => e.action)
      .filter((a) => a.startsWith('change.')),
    ['change.create', 'change.submit', 'change.evaluate', 'change.decide'],
  );
});

test('comité : ordre du jour, participants, décision liée, pièces jointes par référence, clôture figée', async () => {
  const env = await governanceEnv();
  const m = await env.gov.meetings.create(env.project.id, {
    title: 'COPIL de mars',
    date: '2026-03-20',
    agenda: [{ title: 'Point d’avancement' }],
    participants: [{ resourceId: env.manager.id }, { resourceId: env.sponsor.id }],
    attachments: [{ name: 'Support', link: 'https://exemple.test/support' }],
  });
  await assert.rejects(
    env.gov.meetings.update(env.project.id, m.id, { attachments: [{ name: 'Piège', link: 'javascript:alert(1)' }] }),
    rejectsWith('E_VALIDATION'),
  );
  const decision = await env.gov.meetings.addDecision(env.project.id, m.id, { subject: 'Valider le jalon' });
  assert.equal((await env.gov.meetings.get(env.project.id, m.id)).decisionIds[0], decision.id);
  assert.equal(env.disk('decisions.json').decisions.length, 1);
  await assert.rejects(env.gov.meetings.close(env.project.id, m.id, ''), rejectsWith('E_VALIDATION'));
  await env.gov.meetings.close(env.project.id, m.id, 'Compte rendu validé');
  await assert.rejects(env.gov.meetings.update(env.project.id, m.id, { title: 'x' }), rejectsWith('E_VALIDATION'));
  await assert.rejects(env.gov.meetings.remove(env.project.id, m.id), rejectsWith('E_VALIDATION'));
});

test('alertes : risque critique, acquittement partagé motivé, réapparition si la criticité augmente', async () => {
  const env = await governanceEnv();
  const risk = await env.gov.risks.create(env.project.id, riskInput(env.manager.id, { probability: 4, impact: 4 }));
  const { open } = await env.gov.alerts.list();
  assert.deepEqual(
    open.map((a) => a.type),
    ['risk.critical'],
  );
  assert.deepEqual(await env.gov.alerts.count(), { total: 1, critical: 1 });
  await assert.rejects(env.governance('user').alerts.acknowledge(open[0].key, { reason: 'ok' }), rejectsWith('E_FORBIDDEN'));
  await assert.rejects(env.gov.alerts.acknowledge(open[0].key, { reason: ' ' }), rejectsWith('E_VALIDATION'));
  await env.gov.alerts.acknowledge(open[0].key, { reason: 'Traité au COPIL' });
  const after = await env.gov.alerts.list();
  assert.deepEqual([after.open.length, after.acknowledged.length, after.acknowledged[0].acknowledgement.reason], [0, 1, 'Traité au COPIL']);
  assert.equal(env.disk('decisions.json').alertAcks.length, 1);
  assert.ok(env.sharedAudit().some((e) => e.action === 'alert.acknowledge' && e.projectId === env.project.id));
  await env.gov.risks.update(env.project.id, risk.id, { impact: 5 });
  assert.equal((await env.gov.alerts.list()).open.length, 1, 'l’aggravation réactive l’alerte');
});

test('alertes : un projet réservé aux gestionnaires est invisible pour l’Utilisateur', async () => {
  const env = await governanceEnv();
  await env.as('manager').service.update(env.project.id, { visibility: 'managers' });
  await env.gov.risks.create(env.project.id, riskInput(env.manager.id, { probability: 5, impact: 5 }));
  assert.equal((await env.governance('user').alerts.list()).open.length, 0);
  await assert.rejects(env.governance('user').risks.list(env.project.id), rejectsWith('E_NOT_FOUND'));
});

test('journal du projet filtré par famille d’actions', async () => {
  const env = await governanceEnv();
  await env.gov.risks.create(env.project.id, riskInput(env.manager.id));
  await env.gov.decisions.create(env.project.id, { subject: 'D' });
  const repo = env.as('manager').repos.audit;
  assert.equal((await repo.listForProject(env.project.id, { prefixes: ['risk.'] })).length, 1);
  assert.equal((await repo.listForProject(env.project.id, { prefixes: ['risk.', 'decision.'] })).length, 2);
});
