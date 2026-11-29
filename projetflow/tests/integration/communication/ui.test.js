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
  const { project } = await env.service.create(
    projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31', sponsorId: env.sponsor.id }),
  );
  const comm = env.app.communication;
  return { ...env, project, comm };
}

test('tableau de bord : indicateurs, couverture et listes ; navigation du module avec aria-current', async () => {
  const env = await world();
  await env.comm.stakeholders.create({ projectId: env.project.id, name: 'Camille', influence: 5, interest: 4 });
  await env.comm.communications.create({
    projectId: env.project.id,
    type: 'info_note',
    title: 'Point',
    audience: 'sponsor',
    channel: 'email',
    content: 'x',
  });
  env.app.router.navigate('/communication');
  await until(() => page(env).querySelector('[data-kpi="planned"]'), { label: 'tableau de bord' });
  assert.equal(page(env).querySelector('h1').textContent, 'Tableau de bord de la communication');
  assert.equal(page(env).querySelector('[data-kpi="planned"] dd').textContent, '1');
  assert.match(page(env).querySelector('[data-kpi="coverage"]').textContent, /0 %/);
  assert.ok(page(env).querySelector('nav[aria-label="Écrans de la communication"] a[aria-current="page"]'));
  assert.match(page(env).textContent, /Parties prenantes les plus impactées/);
  env.app.stop();
});

test('création par le formulaire, validation (motif exigé pour l’auteur), diffusion confirmée : rien ne part sans confirmation', async () => {
  const env = await world();
  env.app.router.navigate(`/projets/${env.project.id}/communication/nouvelle`);
  const form = await until(() => page(env).querySelector('form[aria-label="Nouvelle communication"]'), { label: 'formulaire' });
  typeInto(form.elements.title, 'Lancement du projet');
  form.elements.audience.value = 'sponsor';
  form.elements.channel.value = 'email';
  form.elements.approverId.value = env.sponsor.id;
  typeInto(form.elements.content, '# Lancement\n\nBonjour.');
  form.requestSubmit();
  await until(() => disk(env, 'communication.json').communications.length === 1, { label: 'communication créée' });
  const id = disk(env, 'communication.json').communications[0].id;
  await until(() => byAction(page(env), 'submit'), { label: 'fiche' });
  click(byAction(page(env), 'submit'));
  await until(() => disk(env, 'communication.json').communications[0].status === 'in_review', { label: 'en revue' });
  await until(() => byAction(page(env), 'approve'), { label: 'bouton valider' });
  click(byAction(page(env), 'approve'));
  const dlg = await until(topDialog);
  dlg.querySelector('form').requestSubmit(); // sans motif : l'auteur est l'Administrateur connecté
  await until(() => /motif est obligatoire/.test(topDialog()?.textContent ?? ''), { label: 'erreur affichée' });
  assert.equal(disk(env, 'communication.json').communications[0].status, 'in_review');
  typeInto(dlg.querySelector('[name="comment"]'), 'Urgence');
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'communication.json').communications[0].status === 'validated', { label: 'validée' });
  await until(() => !dialog());
  // Diffusion : sans coche de confirmation, l'envoi est refusé et rien n'est enregistré.
  await until(() => byAction(page(env), 'send'), { label: 'bouton diffusion' });
  click(byAction(page(env), 'send'));
  const send = await until(topDialog);
  send.querySelector('form').requestSubmit();
  await until(() => /confirmée explicitement/.test(topDialog()?.textContent ?? ''), { label: 'confirmation exigée' });
  assert.equal(disk(env, 'communication.json').communications[0].status, 'validated');
  send.querySelector('[name="confirm"]').checked = true;
  send.querySelector('form').requestSubmit();
  await until(() => disk(env, 'communication.json').communications[0].status === 'sent', { label: 'diffusion enregistrée' });
  assert.equal(disk(env, 'communication.json').communications[0].diffusion.simulated, true);
  await until(() => page(env).textContent.includes('aucun envoi automatique'), { label: 'mention simulée' });
  assert.ok(disk(env, 'audit.json').entries.some((e) => e.action === 'communication.send'));
  assert.ok(id);
  env.app.stop();
});

test('le contenu d’un message est affiché comme texte : aucune balise ni script interprété', async () => {
  const env = await world();
  const c = await env.comm.communications.create({
    projectId: env.project.id,
    type: 'announcement',
    title: '<img src=x onerror=alert(1)>',
    audience: 'users',
    channel: 'intranet',
    content: '# Titre <script>window.__pwn = 1</script>\n\n- <b>gras</b>',
  });
  env.app.router.navigate(`/communication/${c.id}`);
  await until(() => page(env).querySelector('.document-preview'), { label: 'fiche' });
  assert.equal(page(env).querySelector('script, img'), null);
  assert.equal(globalThis.window.__pwn, undefined);
  assert.match(page(env).querySelector('.document-preview').textContent, /<script>window\.__pwn = 1<\/script>/);
  assert.match(page(env).textContent, /<img src=x onerror=alert\(1\)>/);
  env.app.stop();
});

test('parties prenantes : saisie, matrice SVG accessible avec tableau équivalent, suppression logique avec motif', async () => {
  const env = await world();
  env.app.router.navigate('/communication/parties-prenantes');
  await until(() => byAction(page(env), 'new-stakeholder'), { label: 'annuaire' });
  click(byAction(page(env), 'new-stakeholder'));
  const dlg = await until(topDialog);
  typeInto(dlg.querySelector('[name="name"]'), 'Camille Client');
  dlg.querySelector('[name="influence"]').value = '5';
  dlg.querySelector('[name="interest"]').value = '5';
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'stakeholders.json').stakeholders.length === 1, { label: 'partie prenante créée' });
  await until(() => !dialog());
  env.app.router.navigate('/communication/matrice');
  const svg = await until(() => page(env).querySelector('svg.stakeholder-matrix'), { label: 'matrice' });
  assert.ok(svg.getAttribute('aria-labelledby') && svg.querySelector('title') && svg.querySelector('desc'));
  const point = svg.querySelector('[data-stakeholder]');
  assert.equal(point.getAttribute('tabindex'), '0');
  assert.match(point.getAttribute('aria-label'), /Camille Client, influence 5, intérêt 5/);
  assert.match(page(env).textContent, /Gérer de près[^]*Camille Client \(5\/5\)/, 'équivalent textuel');
  env.app.router.navigate('/communication/parties-prenantes');
  await until(() => byAction(page(env), 'delete-stakeholder'), { label: 'annuaire rechargé' });
  click(byAction(page(env), 'delete-stakeholder'));
  const del = await until(topDialog);
  click(byAction(del, 'confirm'));
  await until(() => /motif est obligatoire/.test(topDialog()?.textContent ?? ''), { label: 'motif exigé' });
  typeInto(del.querySelector('input[name="reason"]'), 'Départ');
  click(byAction(del, 'confirm'));
  await until(() => disk(env, 'stakeholders.json').stakeholders[0].deletedAt, { label: 'supprimée logiquement' });
  env.app.stop();
});

test('réunion : création par l’interface, compte rendu généré (texte), action → tâche', async () => {
  const env = await world();
  env.app.router.navigate(`/projets/${env.project.id}/reunions/nouvelle`);
  const dlg = await until(topDialog, { label: 'formulaire de réunion' });
  typeInto(dlg.querySelector('[name="title"]'), 'Revue du <b>projet</b>');
  dlg.querySelector('[name="scheduledAt"]').value = '2026-04-02T09:30';
  dlg.querySelector('[name="organizerId"]').value = env.manager.id;
  typeInto(dlg.querySelector('[name="agenda"]'), 'Avancement\nRisques');
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'meetings.json').meetings.length === 1, { label: 'réunion créée' });
  const id = disk(env, 'meetings.json').meetings[0].id;
  await until(() => byAction(page(env), 'generate-minutes') || [...page(env).querySelectorAll('[role="tab"]')].length, {
    label: 'fiche réunion',
  });
  await env.comm.meetings.addAction(id, { title: 'Diffuser', ownerId: env.manager.id, dueDate: '2026-04-09' });
  env.app.router.navigate(`/communication/reunions/${id}`);
  const tab = (label) => [...page(env).querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith(label));
  await until(() => tab('Compte rendu'), { label: 'onglets' });
  click(tab('Compte rendu'));
  click(await until(() => byAction(page(env), 'generate-minutes')));
  await until(() => disk(env, 'meetings.json').meetings[0].minutes?.content, { label: 'compte rendu généré' });
  await until(() => page(env).querySelector('.document-preview'), { label: 'aperçu' });
  assert.equal(page(env).querySelector('.document-preview b'), null, 'aucune balise interprétée');
  assert.match(page(env).querySelector('.document-preview').textContent, /Revue du <b>projet<\/b>/);
  click(tab('Actions'));
  click(await until(() => byAction(page(env), 'action-to-task'), { label: 'bouton tâche' }));
  await until(() => disk(env, 'meetings.json').meetings[0].actions[0].taskId, { label: 'tâche créée' });
  env.app.stop();
});

test('notifications : évaluation à l’ouverture, lecture locale au poste, règle modifiable par l’Administrateur', async () => {
  const env = await world();
  await env.app.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Critique',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  env.app.router.navigate('/communication/notifications');
  await until(() => byAction(page(env), 'mark-read'), { label: 'notifications' });
  assert.match(page(env).querySelector('[data-role="unread-count"]').textContent, /^[1-9]\d* non lue/);
  click(byAction(page(env), 'mark-all-read'));
  await until(() => /^0 non lue/.test(page(env).querySelector('[data-role="unread-count"]')?.textContent ?? ''), { label: 'tout lu' });
  assert.equal(JSON.stringify(disk(env, 'comm-notifications.json')).includes('"read"'), false, 'la lecture n’est pas écrite sur OneDrive');
  const rules = [...page(env).querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith('Règles'));
  click(rules);
  click(await until(() => page(env).querySelector('[data-action="edit-rule"]')));
  const dlg = await until(topDialog);
  dlg.querySelector('[name="enabled"]').checked = false;
  dlg.querySelector('form').requestSubmit();
  await until(() => disk(env, 'comm-notifications.json').notificationConfigs.some((c) => c.enabled === false), {
    label: 'règle désactivée',
  });
  env.app.stop();
});

test('Utilisateur : consultation seule (aucun bouton de création) ; onglet « Communication » dans la fiche projet', async () => {
  const env = await world();
  const c = await env.comm.communications.create({
    projectId: env.project.id,
    type: 'info_note',
    title: 'Visible',
    audience: 'users',
    channel: 'intranet',
    content: 'x',
  });
  env.app.router.navigate(`/projets/${env.project.id}/communication`);
  const tab = await until(() => [...page(env).querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Communication'), {
    label: 'onglet projet',
  });
  assert.ok(tab);
  await switchRole(env, 'user');
  env.app.router.navigate('/communication/liste');
  await until(() => page(env).querySelector('table tbody tr'), { label: 'liste' });
  assert.equal(byAction(page(env), 'new-communication'), null);
  assert.match(page(env).textContent, /Visible/);
  env.app.router.navigate(`/communication/${c.id}`);
  await until(() => page(env).querySelector('.document-preview, .muted'), { label: 'fiche' });
  for (const action of ['edit', 'submit', 'approve', 'send', 'archive']) assert.equal(byAction(page(env), action), null, action);
  env.app.router.navigate('/communication/nouveau');
  await until(() => /refus|autorisé|Accès/i.test(page(env).textContent), { label: 'accès refusé' });
  env.app.stop();
});
