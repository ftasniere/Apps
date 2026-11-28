import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, dialog, topDialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const page = (env) => env.root.querySelector('main');
const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
const byAction = (scope, action) => scope.querySelector(`[data-action="${action}"]`);

async function world(options = {}) {
  const env = await adminWithData(options);
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const docs = env.app.documents;
  const a = await docs.service.create({
    projectId: project.id,
    title: 'Charte Atlas',
    type: 'charter',
    authorId: env.manager.id,
    tags: ['gouvernance'],
    phase: 'initiation',
    validatorId: env.sponsor.id,
  });
  const b = await docs.service.create({
    projectId: project.id,
    title: 'Plan de communication',
    type: 'communication_plan',
    phase: 'execution',
  });
  return { ...env, project, docs, a, b };
}

test('bibliothèque : liste, recherche, filtre, bascule liste/grille, favoris, compteur et accessibilité de base', async () => {
  const env = await world();
  env.app.router.navigate('/documents');
  await until(() => page(env).querySelector('table tbody tr'), { label: 'liste' });
  assert.equal(page(env).querySelector('h1').textContent, 'Bibliothèque documentaire');
  assert.match(page(env).querySelector('[data-role="result-count"]').textContent, /2 document\(s\)/);
  assert.ok(page(env).querySelector('nav[aria-label="Écrans des documents"] a[aria-current="page"]'));
  // Recherche plein texte.
  const form = page(env).querySelector('form[role="search"]');
  typeInto(form.elements.text, 'atlas');
  form.requestSubmit();
  await until(() => /1 document\(s\)/.test(page(env).querySelector('[data-role="result-count"]').textContent), {
    label: 'résultat filtré',
  });
  assert.match(page(env).textContent, /Charte Atlas/);
  assert.doesNotMatch(page(env).querySelector('[data-role="results"]').textContent, /Plan de communication/);
  // Réinitialiser, puis vue grille.
  click(byAction(page(env), 'reset-filters'));
  await until(() => /2 document\(s\)/.test(page(env).querySelector('[data-role="result-count"]').textContent), { label: 'réinitialisé' });
  click(page(env).querySelector('[data-view="grid"]'));
  await until(() => page(env).querySelector('article.document-card'), { label: 'grille' });
  assert.equal(page(env).querySelectorAll('article.document-card').length, 2);
  assert.equal(page(env).querySelector('[data-view="grid"]').getAttribute('aria-pressed'), 'true');
  // Favori : persistant (local), annoncé par aria-pressed.
  click(byAction(page(env), 'favorite'));
  await until(() => page(env).querySelector('[data-action="favorite"][aria-pressed="true"]'), { label: 'favori' });
  assert.equal((await env.app.documents.service.list({})).total, 2, 'les favoris ne sont jamais écrits sur OneDrive');
  assert.equal(JSON.stringify(disk(env, 'documents.json')).includes('favorites'), false);
  env.app.stop();
});

test('bibliothèque : filtres combinés, favoris et actions groupées (archivage, attribution), export CSV', async () => {
  const env = await world();
  env.app.router.navigate('/documents');
  await until(() => page(env).querySelector('table tbody tr'));
  const form = page(env).querySelector('form[role="search"]');
  form.querySelector('details').open = true;
  form.elements.phase.value = 'execution';
  form.requestSubmit();
  await until(() => /1 document\(s\)/.test(page(env).querySelector('[data-role="result-count"]').textContent));
  assert.match(page(env).querySelector('[data-role="results"]').textContent, /Plan de communication/);
  click(byAction(page(env), 'reset-filters'));
  await until(() => /2 document\(s\)/.test(page(env).querySelector('[data-role="result-count"]').textContent));
  // Sélection groupée : attribution d'un responsable.
  const boxes = [...page(env).querySelectorAll('tbody input[type="checkbox"]')];
  boxes.forEach((b) => {
    b.checked = true;
    b.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  const bulk = await until(() => page(env).querySelector('[data-role="bulk"] [role="group"]'), { label: 'barre d’actions groupées' });
  assert.match(bulk.textContent, /2 sélectionné\(s\)/);
  bulk.querySelector('select').value = env.sponsor.id;
  click(byAction(bulk, 'bulk-assign'));
  await until(() => disk(env, 'documents.json').documents.every((d) => d.ownerId === env.sponsor.id), { label: 'responsable attribué' });
  // Export CSV des métadonnées (téléchargement local, journalisé).
  const files = [];
  const { documents } = env.app;
  const file = await documents.service.exportMetadata('csv', {});
  files.push(file);
  assert.equal(file.count, 2);
  env.app.stop();
});

test('fiche document : détails, onglets, source sûre (http/https), cycle revue → validation → publication par l’interface', async () => {
  const env = await world();
  await env.docs.service.update(env.a.id, {
    sourceType: 'sharepoint',
    sourceUrl: 'https://contoso.sharepoint.com/sites/x/charte.docx',
    fileName: 'charte.docx',
    fileSize: 2048,
    checksum: `sha256:${'c'.repeat(64)}`,
  });
  env.app.router.navigate(`/documents/${env.a.id}`);
  await until(() => page(env).querySelector('h1')?.textContent.includes('Charte Atlas'), { label: 'fiche' });
  assert.deepEqual(
    [...page(env).querySelectorAll('[role="tab"]')].map((t) => t.textContent),
    ['Détails', 'Versions', 'Revue et validation', 'Documents liés', 'Commentaires (0)', 'Historique'],
  );
  const link = page(env).querySelector('a[href^="https://contoso.sharepoint.com"]');
  assert.deepEqual([link.target, link.rel], ['_blank', 'noopener noreferrer']);
  assert.match(page(env).textContent, /2,0 Ko/);

  // Demande de revue (fenêtre) → réponse → validation → publication.
  const tab = (label) => [...page(env).querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith(label));
  click(tab('Revue'));
  click(await until(() => byAction(page(env), 'request-review'), { label: 'bouton de revue' }));
  const dlg = await until(topDialog);
  dlg.querySelector(`input[name="reviewer.${env.sponsor.id}"]`).checked = true;
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'documents.json').documents.find((d) => d.id === env.a.id).status === 'in_review', { label: 'en revue' });
  await until(() => !dialog());
  click(tab('Revue'));
  click(await until(() => byAction(page(env), 'respond-review'), { label: 'répondre' }));
  const resp = await until(topDialog);
  resp.querySelector('[name="decision"]').value = 'accepted';
  resp.querySelector('form').requestSubmit();
  await until(() => disk(env, 'documents.json').documents.find((d) => d.id === env.a.id).status === 'to_validate', { label: 'à valider' });
  await until(() => !dialog());
  click(tab('Revue'));
  click(await until(() => byAction(page(env), 'validate'), { label: 'valider' }));
  const val = await until(topDialog);
  val.querySelector('[name="decision"]').value = 'approved';
  typeInto(val.querySelector('[name="comment"]'), 'Conforme');
  val.querySelector('form').requestSubmit();
  await until(() => disk(env, 'documents.json').documents.find((d) => d.id === env.a.id).status === 'validated', { label: 'validé' });
  await until(() => !dialog());
  click(tab('Revue'));
  assert.match(page(env).textContent, /Empreinte de signature/);
  click(await until(() => byAction(page(env), 'publish'), { label: 'publier' }));
  const pub = await until(topDialog);
  pub.querySelector('form').requestSubmit();
  await until(() => disk(env, 'documents.json').documents.find((d) => d.id === env.a.id).status === 'published', { label: 'publié' });
  const actions = disk(env, 'audit.json').entries.map((e) => e.action);
  for (const a of ['document.review.request', 'document.review.respond', 'document.validate', 'document.publish'])
    assert.ok(actions.includes(a), a);
  env.app.stop();
});

test('formulaire : création par l’interface (lien javascript: refusé avec message), puis modification et verrou levé', async () => {
  const env = await world();
  env.app.router.navigate(`/projets/${env.project.id}/documents/nouveau`);
  const form = await until(() => page(env).querySelector('form[aria-label="Nouveau document"]'), { label: 'formulaire' });
  typeInto(form.elements.title, 'Compte rendu du comité');
  form.elements.type.value = 'minutes';
  form.elements.sourceType.value = 'url';
  typeInto(form.elements.sourceUrl, 'javascript:alert(1)');
  form.requestSubmit();
  const error = await until(() => page(env).querySelector('[role="alert"]:not([hidden])'), { label: 'erreur de lien' });
  assert.match(error.textContent, /http ou https/);
  assert.equal(disk(env, 'documents.json').documents.length, 2, 'rien n’est écrit');
  typeInto(form.elements.sourceUrl, 'https://exemple.org/cr.pdf');
  form.requestSubmit();
  await until(() => disk(env, 'documents.json').documents.length === 3, { label: 'document créé' });
  const created = disk(env, 'documents.json').documents.find((d) => d.title === 'Compte rendu du comité');
  assert.equal(created.projectId, env.project.id, 'projet prérempli par la route');
  await until(() => window.location.hash === `#/documents/${created.id}`, { label: 'navigation vers la fiche' });
  env.app.router.navigate(`/documents/${created.id}/modifier`);
  const edit = await until(() => page(env).querySelector('form[aria-label="Modifier le document"]'), { label: 'modification' });
  assert.ok(disk(env, 'documents.json').documents.find((d) => d.id === created.id).lock, 'verrou pris à l’ouverture');
  typeInto(edit.elements.title, 'Compte rendu révisé');
  edit.requestSubmit();
  await until(() => disk(env, 'documents.json').documents.find((d) => d.id === created.id).title === 'Compte rendu révisé');
  assert.equal(disk(env, 'documents.json').documents.find((d) => d.id === created.id).lock, null, 'verrou levé à l’enregistrement');
  env.app.stop();
});

test('onglet « Documents » de la fiche projet : récents, à valider, publiés, liés aux risques et décisions, boutons de création', async () => {
  const env = await world();
  const risk = await env.app.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Risque A',
    probability: 2,
    impact: 2,
    ownerId: env.manager.id,
  });
  await env.docs.links.link(env.a.id, { type: 'risk', id: risk.id });
  env.app.router.navigate(`/projets/${env.project.id}/documents`);
  await until(() => page(env).querySelector('[aria-label="Documents récents"]'), { label: 'onglet documents' });
  const tabPanel = page(env);
  for (const title of ['Documents récents', 'Documents à valider', 'Documents publiés', 'Documents liés aux risques et aux décisions'])
    assert.ok(tabPanel.querySelector(`section[aria-label="${title}"]`), title);
  assert.match(tabPanel.querySelector('section[aria-label="Documents liés aux risques et aux décisions"]').textContent, /Charte Atlas/);
  assert.ok(byAction(tabPanel, 'new-document'));
  env.app.stop();
});

test('navigation croisée : documents liés à un risque, depuis la page dédiée', async () => {
  const env = await world();
  const risk = await env.app.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Risque B',
    probability: 2,
    impact: 2,
    ownerId: env.manager.id,
  });
  await env.docs.links.link(env.a.id, { type: 'risk', id: risk.id });
  env.app.router.navigate(`/documents/lies/risk/${risk.id}`);
  await until(() => /Charte Atlas/.test(page(env).textContent), { label: 'document lié' });
  assert.match(page(env).querySelector('h1').textContent, /Documents liés : risque/);
  env.app.stop();
});

test('profil Utilisateur : consultation seulement (aucun bouton d’écriture) ; un document restreint reste invisible', async () => {
  const env = await world();
  await env.docs.service.create({
    projectId: env.project.id,
    title: 'Dossier du comité de direction',
    type: 'other',
    confidentiality: 'restricted',
  });
  await switchRole(env, 'user');
  env.app.router.navigate('/documents');
  await until(() => page(env).querySelector('table tbody tr'), { label: 'liste utilisateur' });
  assert.equal(byAction(page(env), 'new-document'), null);
  assert.equal(page(env).querySelectorAll('tbody input[type="checkbox"]').length, 0, 'pas de sélection groupée');
  assert.doesNotMatch(page(env).textContent, /Dossier du comité de direction/);
  assert.match(page(env).querySelector('[data-role="result-count"]').textContent, /2 document\(s\)/);
  env.app.router.navigate(`/documents/${env.a.id}`);
  await until(() => page(env).querySelector('h1')?.textContent.includes('Charte Atlas'));
  assert.equal(byAction(page(env), 'edit'), null);
  assert.equal(byAction(page(env), 'delete'), null);
  env.app.router.navigate('/documents/nouveau');
  await until(() => /Accès refusé/.test(document.body.textContent), { label: 'accès refusé' });
  env.app.stop();
});

test('modèles : import des modèles standards, aperçu, génération DOCX puis fiche en brouillon', async () => {
  const env = await world();
  env.app.router.navigate('/documents/modeles');
  await until(() => byAction(page(env), 'seed-templates'), { label: 'page modèles' });
  assert.equal(page(env).querySelector('h1').textContent, 'Modèles de documents');
  click(byAction(page(env), 'seed-templates'));
  await until(() => page(env).querySelectorAll('tbody tr').length === 10, { label: '10 modèles' });
  // Aperçu : texte uniquement (aucun HTML interprété), plan de titres cohérent.
  click(page(env).querySelector('[data-action="preview-template"]'));
  const dlg = await until(topDialog, { label: 'aperçu' });
  await until(() => dlg.querySelector('.document-preview'), { label: 'aperçu rendu' });
  assert.match(dlg.textContent, /Refonte|Projet/);
  assert.equal(dlg.querySelector('.document-preview h1, .document-preview script'), null);
  click(dlg.querySelector('[data-action="close"]'));
  // Génération.
  click(page(env).querySelector('[data-action="generate-template"]'));
  const gen = await until(topDialog, { label: 'génération' });
  gen.querySelector('[name="projectId"]').value = env.project.id;
  gen.querySelector('form').requestSubmit();
  await until(() => disk(env, 'documents.json').documents.some((d) => d.fromTemplate), { label: 'document généré' });
  const created = disk(env, 'documents.json').documents.find((d) => d.fromTemplate);
  assert.equal(created.status, 'draft');
  assert.match(created.sourcePath, /^documents\/PRJ-2026-001\//);
  await until(() => page(env).querySelector('h1')?.textContent.includes(created.title), { label: 'fiche ouverte' });
  env.app.stop();
});

test('modèles : un Utilisateur peut consulter mais ni créer, ni importer, ni supprimer', async () => {
  const env = await world();
  await env.docs.templates.seedStandard();
  await switchRole(env, 'user');
  env.app.router.navigate('/documents/modeles');
  await until(() => page(env).querySelectorAll('tbody tr').length === 10, { label: 'liste' });
  for (const action of ['new-template', 'seed-templates', 'edit-template', 'delete-template', 'duplicate-template', 'generate-template'])
    assert.equal(byAction(page(env), action), null, action);
  assert.ok(byAction(page(env), 'preview-template'));
  env.app.stop();
});

test('diffusion : à traiter, publications récentes, expiration, orphelins ; rediffusion', async () => {
  const env = await world();
  const { docs } = env;
  await docs.reviews.requestReview(env.a.id, { reviewerIds: [env.sponsor.id] });
  await docs.reviews.respond(env.a.id, { decision: 'accepted', reviewerId: env.sponsor.id });
  await docs.reviews.validate(env.a.id, { decision: 'approved' });
  await docs.reviews.publish(env.a.id);
  env.app.router.navigate('/documents/diffusion');
  await until(() => byAction(page(env), 'distribute'), { label: 'diffusion' });
  assert.match(page(env).textContent, /Documents orphelins/);
  click(byAction(page(env), 'distribute'));
  const dlg = await until(topDialog);
  dlg.querySelector(`input[name="recipient.${env.sponsor.id}"]`).checked = true;
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'documents.json').documents.find((d) => d.id === env.a.id).distribution.history.length === 2, {
    label: 'diffusion enregistrée',
  });
  env.app.stop();
});

test('réglages des documents : Administrateur seulement ; enregistrement validé et lien personne ↔ compte', async () => {
  const env = await world();
  env.app.router.navigate('/parametres/documents');
  await until(() => page(env).querySelector('form [name="types"]'), { label: 'réglages' });
  const form = page(env).querySelector('form');
  form.elements.types.value = `${form.elements.types.value}\naudit | Rapport d’audit`;
  form.elements.lockMinutes.value = '2';
  form.requestSubmit();
  await until(() => /5 à 480/.test(page(env).querySelector('.form-error')?.textContent ?? ''), { label: 'erreur de validation' });
  form.elements.lockMinutes.value = '45';
  form.requestSubmit();
  await until(() => disk(env, 'documents.json').documentSettings[0]?.lockMinutes === 45, { label: 'réglages enregistrés' });
  assert.ok(disk(env, 'documents.json').documentSettings[0].types.some((t) => t.code === 'audit'));
  // Association d'une personne à un compte.
  await until(() => page(env).querySelector('[data-action="link-account"]'), { label: 'section comptes' });
  const input = page(env).querySelector(`input[name="account.${env.sponsor.id}"]`);
  typeInto(input, 'sam.exemple');
  click(input.closest('.row-actions').querySelector('[data-action="link-account"]'));
  await until(() => disk(env, 'resources.json').resources.find((r) => r.id === env.sponsor.id).accountLogin === 'sam.exemple', {
    label: 'compte associé',
  });
  await switchRole(env, 'manager');
  env.app.router.navigate('/parametres/documents');
  await until(() => !page(env).querySelector('form [name="types"]'), { label: 'accès refusé' });
  assert.equal(page(env).querySelector('form [name="types"]'), null);
  assert.doesNotMatch(page(env).textContent, /Types de documents/);
  assert.ok(page(env).textContent.trim().length > 0, 'un message explique le refus');
  env.app.stop();
});

test('risques et décisions : lien « Documents liés » vers la liste filtrée', async () => {
  const env = await world();
  const risk = await env.app.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    probability: 3,
    impact: 4,
    ownerId: env.manager.id,
  });
  const doc = await env.docs.service.create({ projectId: env.project.id, title: 'Note risque', type: 'other' });
  await env.docs.links.link(doc.id, { type: 'risk', id: risk.id });
  env.app.router.navigate(`/projets/${env.project.id}/gouvernance/risques`);
  const link = await until(() => byAction(page(env), 'linked-documents'), { label: 'lien' });
  assert.equal(link.getAttribute('href'), `#/documents/lies/risk/${risk.id}`);
  click(link);
  await until(() => /Note risque/.test(page(env).textContent), { label: 'documents liés' });
  env.app.stop();
});
