/** Recherche globale : multi-objets, ouverture directe, filtres par type, droits, mise en évidence, index à jour. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integrationEnv } from '../../helpers/integration-env.js';
import { publishedCard } from '../../helpers/methodology-env.js';

const typesOf = (r) => [...new Set(r.items.map((i) => i.type))].sort();

async function seeded() {
  const env = await integrationEnv();
  const mgr = env.mgr;
  const risk = await mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    description: 'Le fournisseur unique du portail peut faire défaut',
    probability: 4,
    impact: 5,
    ownerId: env.manager.id,
  });
  const decision = await mgr.governance.decisions.create(env.project.id, {
    subject: 'Choisir le fournisseur d’hébergement',
    context: 'Deux offres reçues',
  });
  const { task } = await mgr.planning.service.createTask(env.project.id, {
    name: 'Auditer le fournisseur',
    durationDays: 2,
    description: 'Visite sur site',
  });
  const { milestone } = await mgr.planning.service.createMilestone(env.project.id, {
    name: 'Contrat fournisseur signé',
    mode: 'manual',
    date: '2099-06-01',
  });
  const doc = await mgr.documents.service.create(
    env.docInput({ title: 'Cahier des charges fournisseur', description: 'Exigences techniques' }),
  );
  const comm = await env
    .comm('manager', 'usr_MANAGER')
    .communications.create(env.commInput({ title: 'Annonce du fournisseur retenu', content: 'Le fournisseur est choisi.' }));
  const meeting = await env
    .comm('manager', 'usr_MANAGER')
    .meetings.create(env.meetingInput({ title: 'Revue du fournisseur', agenda: [{ title: 'Contrat' }] }));
  const card = await publishedCard(env, { title: 'Évaluer un fournisseur', category: 'risks', keywords: ['fournisseur'] });
  return { env, risk, decision, task, milestone, doc, comm, meeting, card };
}

test('recherche simultanée dans les neuf types d’objets, avec type, projet, phase, statut, date et ouverture directe', async () => {
  const { env, risk, decision, task, milestone, doc, comm, meeting, card } = await seeded();
  const r = await env.mgr.search.search('fournisseur');
  assert.deepEqual(typesOf(r), ['communication', 'decision', 'document', 'meeting', 'methodology', 'milestone', 'risk', 'task']);
  const find = (id) => r.items.find((i) => i.id === id);
  for (const [id, type] of [
    [risk.id, 'risk'],
    [decision.id, 'decision'],
    [task.id, 'task'],
    [milestone.id, 'milestone'],
    [doc.id, 'document'],
    [comm.id, 'communication'],
    [meeting.id, 'meeting'],
    [card.id, 'methodology'],
  ]) {
    const item = find(id);
    assert.equal(item.type, type);
    assert.ok(item.typeLabel && item.statusLabel, type);
    assert.ok(item.route.path.startsWith('/'), type);
  }
  assert.equal(find(risk.id).projectLabel.includes('Refonte du portail interne'), true);
  assert.equal(find(risk.id).route.path, `/projets/${env.project.id}/gouvernance/risques`);
  assert.equal(find(risk.id).route.focus, `risk:${risk.id}`);
  assert.equal(find(doc.id).route.path, `/documents/${doc.id}`);
  assert.equal(find(meeting.id).route.path, `/communication/reunions/${meeting.id}`);
  assert.equal(find(card.id).route.path, `/methodes/${card.id}`);
  assert.equal(find(card.id).statusLabel, 'Publiée');
  assert.ok(find(milestone.id).date === '2099-06-01');
  assert.equal(r.counts.risk, 1);
  const projectHit = await env.mgr.search.search('portail');
  assert.ok(projectHit.items.some((i) => i.type === 'project' && i.id === env.project.id && i.phaseLabel !== '—'));
});

test('filtres par type et projet ; pagination ; compteurs par type indépendants du filtre', async () => {
  const { env } = await seeded();
  const onlyDocs = await env.mgr.search.search('fournisseur', { types: ['document', 'risk'] });
  assert.deepEqual(typesOf(onlyDocs), ['document', 'risk']);
  assert.equal(onlyDocs.total, 2);
  assert.equal(onlyDocs.counts.task, 1, 'les compteurs ignorent le filtre de type');
  const none = await env.mgr.search.search('fournisseur', { projectIds: ['prj_autre'] });
  assert.equal(none.total, 0);
  const page1 = await env.mgr.search.search('fournisseur', { limit: 3 });
  const page2 = await env.mgr.search.search('fournisseur', { limit: 3, offset: 3 });
  assert.equal(page1.items.length, 3);
  assert.equal(page1.total, page2.total);
  assert.equal(new Set([...page1.items, ...page2.items].map((i) => i.id)).size, 6);
});

test('opérateurs : ET, OU, exclusion, expression exacte ; requête trop courte refusée sans erreur', async () => {
  const { env } = await seeded();
  assert.equal((await env.mgr.search.search('fournisseur contrat')).total > 0, true);
  assert.equal((await env.mgr.search.search('fournisseur -contrat', { types: ['milestone'] })).total, 0);
  assert.ok((await env.mgr.search.search('hébergement OU cahier')).total >= 2);
  assert.equal((await env.mgr.search.search('"fournisseur défaillant"')).items[0].type, 'risk');
  const short = await env.mgr.search.search('f');
  assert.deepEqual([short.tooShort, short.total], [true, 0]);
});

test('mise en évidence : accents ignorés, texte d’origine conservé, HTML jamais interprété', async () => {
  const { env } = await seeded();
  await env.mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: '<img src=x onerror=alert(1)> Sécurité',
    probability: 2,
    impact: 2,
    ownerId: env.manager.id,
  });
  const r = await env.mgr.search.search('securite');
  const item = r.items.find((i) => i.label.includes('<img'));
  assert.equal(item.titleSegments.map((s) => s.text).join(''), '<img src=x onerror=alert(1)> Sécurité');
  assert.deepEqual(
    item.titleSegments.filter((s) => s.hit).map((s) => s.text),
    ['Sécurité'],
  );
});

test('droits : un Utilisateur ne trouve ni brouillons de fiches, ni documents non autorisés ; objets supprimés jamais renvoyés', async () => {
  const { env, risk, card } = await seeded();
  await env.mgr.cards.create(env.card({ title: 'Brouillon fournisseur secret' }));
  const asUser = await env.usr.search.search('fournisseur');
  assert.ok(asUser.items.some((i) => i.id === card.id));
  assert.ok(!asUser.items.some((i) => i.label.includes('Brouillon')));
  assert.ok((await env.mgr.search.search('brouillon fournisseur')).items.some((i) => i.label.includes('Brouillon')));
  await env.mgr.governance.risks.remove(env.project.id, risk.id);
  assert.ok(!(await env.mgr.search.search('fournisseur')).items.some((i) => i.id === risk.id));
});

test('index à jour : un objet créé, renommé ou supprimé est visible immédiatement (aucun index périmé)', async () => {
  const { env, doc } = await seeded();
  assert.equal((await env.mgr.search.search('xylophone')).total, 0);
  await env.mgr.documents.service.update(doc.id, { title: 'Xylophone du projet' });
  assert.equal((await env.mgr.search.search('xylophone')).items[0].id, doc.id);
  await env.mgr.documents.service.update(doc.id, { title: 'Titre neutre' });
  assert.equal((await env.mgr.search.search('xylophone')).total, 0);
});

test('confidentialité : un document confidentiel n’apparaît pas pour un Utilisateur non concerné, mais pour l’Administrateur', async () => {
  const { env } = await seeded();
  const secret = await env.mgr.documents.service.create(
    env.docInput({ title: 'Négociation fournisseur confidentielle', confidentiality: 'confidential' }),
  );
  const asUser = await env.usr.search.search('négociation');
  const asManager = await env.adm.search.search('négociation');
  assert.ok(asManager.items.some((i) => i.id === secret.id));
  assert.ok(!asUser.items.some((i) => i.id === secret.id));
});
