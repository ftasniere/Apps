import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, dialog, topDialog, clickEl } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const page = (env) => env.root.querySelector('main');
const seed = (env, overrides) => env.service.create(projectInput(env.manager.id, overrides));
const field = (env, name) => page(env).querySelector(`form.project-form [name="${name}"]`);
const alertText = (env) => env.root.querySelector('[aria-live]').textContent;

async function openForm(env, path = '/projets/nouveau') {
  env.app.router.navigate(path);
  await until(() => field(env, 'name'), { label: 'formulaire projet' });
}

test('un Gestionnaire crée un projet via le formulaire : code suggéré, écrit sur OneDrive, journalisé', async () => {
  const env = await adminWithData();
  await switchRole(env, 'manager');
  await openForm(env);
  assert.equal(field(env, 'code').value, 'PRJ-2026-001');
  typeInto(field(env, 'name'), 'Refonte du portail');
  typeInto(field(env, 'managerId'), env.manager.id, 'change');
  typeInto(field(env, 'priority'), 'high', 'change');
  typeInto(field(env, 'plannedStart'), '2026-01-05');
  typeInto(field(env, 'plannedEnd'), '2026-09-30');
  typeInto(field(env, 'budget.planned'), '10 000,50');
  typeInto(field(env, 'objectives'), 'Réduire les délais\nAméliorer la satisfaction');
  field(env, 'name').form.requestSubmit();
  await until(() => env.app.router.current().path === '/projets/:id', { label: 'fiche projet' });
  await until(() => page(env).querySelector('h1')?.textContent === 'Refonte du portail');

  const [stored] = disk(env, 'projects.json').projects;
  assert.deepEqual(
    [stored.code, stored.status, stored.priority, stored.budget.planned],
    ['PRJ-2026-001', 'idea', 'high', { amountMinor: 1_000_050, currency: 'EUR' }],
  );
  assert.deepEqual(stored.objectives, ['Réduire les délais', 'Améliorer la satisfaction']);
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'project.create' && e.objectId === stored.id));
  env.app.stop();
});

test('formulaire invalide : erreurs par champ, résumé annoncé avec focus, rien d’écrit', async () => {
  const env = await adminWithData();
  await openForm(env);
  typeInto(field(env, 'code'), '');
  typeInto(field(env, 'plannedStart'), '2026-10-01');
  typeInto(field(env, 'plannedEnd'), '2026-09-01');
  typeInto(field(env, 'budget.planned'), 'abc');
  field(env, 'name').form.requestSubmit();
  const summary = await until(() => page(env).querySelector('.error-summary:not([hidden])'), { label: 'résumé des erreurs' });
  assert.equal(summary.getAttribute('role'), 'alert');
  assert.equal(document.activeElement, summary);
  assert.match(summary.textContent, /erreur\(s\) à corriger/);
  assert.equal(field(env, 'budget.planned').getAttribute('aria-invalid'), 'true');
  assert.match(summary.textContent, /Montant invalide/);
  typeInto(field(env, 'budget.planned'), '');
  field(env, 'name').form.requestSubmit();
  await until(() => field(env, 'name').getAttribute('aria-invalid') === 'true');
  assert.equal(field(env, 'name').getAttribute('aria-invalid'), 'true');
  assert.equal(field(env, 'managerId').getAttribute('aria-invalid'), 'true');
  assert.equal(field(env, 'plannedEnd').getAttribute('aria-invalid'), 'true');
  assert.ok(field(env, 'name').getAttribute('aria-describedby'));
  assert.equal(disk(env, 'projects.json').projects.length, 0);
  summary.querySelector('button').click();
  assert.ok(document.activeElement.matches('input,select,textarea'));
  env.app.stop();
});

test('tous les champs du formulaire ont un nom accessible', async () => {
  const env = await adminWithData();
  await openForm(env);
  const unlabeled = [...page(env).querySelectorAll('form.project-form input, form.project-form select, form.project-form textarea')].filter(
    (el) => {
      const byLabel = el.id && page(env).querySelector(`label[for="${el.id}"]`);
      return !byLabel && !el.getAttribute('aria-label');
    },
  );
  assert.deepEqual(
    unlabeled.map((el) => el.name),
    [],
  );
  assert.ok(page(env).querySelector('h1'));
  env.app.stop();
});

test('ajout d’une personne depuis le formulaire (ressource partagée) et équipe', async () => {
  const env = await adminWithData();
  await openForm(env);
  page(env).querySelector('[data-action="add-person"]').click();
  const dlg = await until(dialog, { label: 'ajout de personne' });
  typeInto(dlg.querySelector('[name="displayName"]'), 'Robin Test');
  dlg.querySelector('form').requestSubmit();
  await until(() => [...field(env, 'managerId').options].some((o) => o.textContent === 'Robin Test'));
  assert.ok(disk(env, 'resources.json').resources.some((r) => r.displayName === 'Robin Test'));
  page(env).querySelector('[data-action="add-team-member"]').click();
  assert.equal(page(env).querySelectorAll('[data-row="team"]').length, 1);
  assert.ok([...page(env).querySelector('[data-row="team"] select').options].some((o) => o.textContent === 'Robin Test'));
  env.app.stop();
});

test('fiche projet : treize onglets, cadrage, équipe, budget et navigation au clavier', async () => {
  const env = await adminWithData();
  const { project } = await seed(env, {
    sponsorId: env.sponsor.id,
    team: [{ resourceId: env.sponsor.id, role: 'Sponsor' }],
    scope: 'Portail RH',
    exclusions: ['Application mobile'],
    benefits: ['Gain de temps'],
    deliverables: [{ id: 'dlv_1', name: 'Dossier de conception', dueDate: '2026-04-01' }],
    acceptanceCriteria: [{ id: 'acc_1', text: 'Recette signée' }],
  });
  env.app.router.navigate(`/projets/${project.id}`);
  await until(() => page(env).querySelector('[role="tablist"]'));
  const tabs = [...page(env).querySelectorAll('[role="tab"]')];
  assert.deepEqual(
    tabs.map((t) => t.textContent),
    [
      'Synthèse',
      'Cadrage',
      'Planning',
      'Tâches',
      'Budget',
      'Risques',
      'Équipe',
      'Documents',
      'Communication',
      'Météo',
      'Méthodes',
      'Décisions',
      'Historique',
    ],
  );
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  tabs[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(document.activeElement, tabs[1]);
  const panel = (i) => page(env).querySelectorAll('[role="tabpanel"]')[i].textContent;
  assert.match(panel(1), /Portail RH/);
  assert.match(panel(1), /Application mobile/);
  assert.match(panel(1), /Dossier de conception/);
  assert.match(panel(1), /Recette signée/);
  assert.match(panel(4), /100\s?000,00\s?€/);
  assert.match(panel(6), /Alex Exemple/);
  assert.match(panel(6), /Sam Exemple/);
  assert.match(panel(3), /prochaine version/);
  env.app.stop();
});

test('lien direct vers un onglet : /projets/:id/budget', async () => {
  const env = await adminWithData();
  const { project } = await seed(env);
  env.app.router.navigate(`/projets/${project.id}/budget`);
  await until(() => page(env).querySelector('[role="tab"][aria-selected="true"]'));
  assert.equal(page(env).querySelector('[role="tab"][aria-selected="true"]').textContent, 'Budget');
  assert.equal(env.root.querySelector('a[data-path="/projets"]').getAttribute('aria-current'), 'page');
  env.app.stop();
});

test('modification via le formulaire : sauvegardée et visible dans l’historique avec le détail', async () => {
  const env = await adminWithData();
  await switchRole(env, 'manager');
  const { project } = await seed(env).catch(async () => env.app.projects.service.create(projectInput(env.manager.id)));
  await openForm(env, `/projets/${project.id}/modifier`);
  assert.equal(field(env, 'name').value, 'Refonte du portail interne');
  typeInto(field(env, 'name'), 'Portail interne v2');
  typeInto(field(env, 'progress'), '75');
  field(env, 'name').form.requestSubmit();
  await until(() => page(env).querySelector('h1')?.textContent === 'Portail interne v2');
  assert.equal(disk(env, 'projects.json').projects[0].progress, 75);
  [...page(env).querySelectorAll('[role="tab"]')].at(-1).click();
  await until(() => /Modification/.test(page(env).querySelectorAll('[role="tabpanel"]')[12].textContent));
  const detail = page(env).querySelectorAll('[role="tabpanel"]')[12].textContent;
  assert.ok(detail.includes('progress') && detail.includes('name'));
  assert.ok(!/team|benefits|exclusions/.test(detail.split('Création')[0]), 'aucune modification fantôme');
  env.app.stop();
});

test('effacer un champ optionnel le retire du projet', async () => {
  const env = await adminWithData();
  const { project } = await seed(env, { sponsorId: env.sponsor.id });
  await openForm(env, `/projets/${project.id}/modifier`);
  typeInto(field(env, 'sponsorId'), '', 'change');
  field(env, 'name').form.requestSubmit();
  await until(() => env.app.router.current().path === '/projets/:id');
  await until(() => !('sponsorId' in disk(env, 'projects.json').projects[0]));
  env.app.stop();
});

test('duplication, archivage et suppression logique depuis la fiche (confirmations)', async () => {
  const env = await adminWithData();
  const { project } = await seed(env, { status: 'closed', actualEnd: '2026-03-01' });
  env.app.router.navigate(`/projets/${project.id}`);
  const action = async (name) => (await until(() => page(env).querySelector(`[data-action="${name}"]`), { label: name })).click();

  await action('duplicate');
  await until(() => page(env).querySelector('h1')?.textContent.endsWith('(copie)'));
  assert.equal(disk(env, 'projects.json').projects.length, 2);
  assert.equal(disk(env, 'projects.json').projects[1].status, 'idea');

  env.app.router.navigate(`/projets/${project.id}`);
  await action('archive');
  (await until(() => dialog()?.querySelector('[data-action="confirm"]'))).click();
  await until(() => disk(env, 'projects.json').projects[0].status === 'archived');
  await until(() => !page(env).querySelector('[data-action="archive"]') && /archivé/i.test(page(env).textContent));
  assert.equal(page(env).querySelector('[data-action="edit"]'), null, 'plus modifiable');

  await action('delete');
  const confirm = await until(() => topDialog()?.querySelector('[data-action="confirm"]'));
  typeInto(topDialog().querySelector('[name="reason"]'), 'Doublon');
  confirm.click();
  await until(() => env.app.router.current().path === '/projets');
  const deleted = disk(env, 'projects.json').projects[0];
  assert.deepEqual([Boolean(deleted.deletedAt), deleted.deletionReason], [true, 'Doublon']);
  env.app.stop();
});

test('un Gestionnaire archive mais ne supprime pas ; un Utilisateur ne voit aucune action', async () => {
  const env = await adminWithData();
  const { project } = await seed(env, { status: 'cancelled' });
  await switchRole(env, 'manager');
  env.app.router.navigate(`/projets/${project.id}`);
  await until(() => page(env).querySelector('[data-action="archive"]'));
  assert.equal(page(env).querySelector('[data-action="delete"]'), null);
  assert.ok(page(env).querySelector('[data-action="edit"]'));
  await env.app.auth.logout(); // la page affichée se met à jour toute seule
  await until(() => !page(env).querySelector('[data-action="edit"]'));
  for (const name of ['edit', 'archive', 'delete', 'duplicate'])
    assert.equal(page(env).querySelector(`[data-action="${name}"]`), null, name);
  env.app.stop();
});

test('un Utilisateur consulte les projets autorisés ; formulaires et historique lui sont fermés', async () => {
  const env = await adminWithData();
  const { project: open } = await seed(env, { code: 'OUV-1', name: 'Projet ouvert' });
  const { project: hidden } = await seed(env, { code: 'RES-1', name: 'Projet réservé', visibility: 'managers' });
  await switchRole(env, 'user');
  env.app.router.navigate('/projets');
  await until(() => page(env).querySelector('tr[data-project-id]'));
  assert.deepEqual(
    [...page(env).querySelectorAll('tr[data-project-id]')].map((r) => r.dataset.projectId),
    [open.id],
  );
  assert.equal(page(env).querySelector('[data-action="new-project"]'), null);
  env.app.router.navigate(`/projets/${hidden.id}`);
  await until(() => /introuvable ou vous n’y avez pas accès/.test(page(env).textContent));
  env.app.router.navigate(`/projets/${open.id}/historique`);
  await until(() => page(env).querySelector('[role="tablist"]'));
  assert.match(page(env).querySelectorAll('[role="tabpanel"]')[12].textContent, /réservé aux gestionnaires/);
  env.app.router.navigate('/projets/nouveau');
  assert.equal(env.win.location.hash, '#/');
  env.app.router.navigate(`/projets/${open.id}/modifier`);
  assert.equal(env.win.location.hash, '#/');
  env.app.stop();
});

test('export CSV et JSON depuis la liste (filtres appliqués), journalisé', async () => {
  const files = [];
  const env = await adminWithData({ download: (file) => files.push(file) });
  await seed(env, { code: 'A-1', name: 'Alpha', priority: 'high' });
  await seed(env, { code: 'B-1', name: 'Bravo', priority: 'low' });
  env.app.router.navigate('/projets');
  (await until(() => page(env).querySelector('[data-action="export-csv"]'))).click();
  await until(() => files.length === 1);
  assert.match(files[0].filename, /^projets-2026-03-02\.csv$/);
  assert.ok(files[0].text.includes('Alpha') && files[0].text.includes('Bravo'));
  page(env).querySelector('[data-action="export-json"]').click();
  await until(() => files.length === 2);
  assert.equal(JSON.parse(files[1].text).count, 2);
  assert.match(alertText(env), /Export JSON : 2 projet/);
  await until(() => disk(env, 'audit.json').entries.filter((e) => e.action === 'project.export').length === 2);
  env.app.stop();
});

test('hors ligne : le projet est créé localement, signalé « en attente », écrit à la reprise', async () => {
  const env = await adminWithData();
  await openForm(env);
  env.mockFs.setPermission(env.folder, 'prompt');
  typeInto(field(env, 'name'), 'Projet hors ligne');
  typeInto(field(env, 'managerId'), env.manager.id, 'change');
  field(env, 'name').form.requestSubmit();
  await until(() => /Enregistrement en attente/.test(alertText(env)));
  assert.equal(disk(env, 'projects.json').projects.length, 0);
  env.mockFs.setPermission(env.folder, 'granted');
  await env.app.onedrive.engine.flush();
  assert.equal(disk(env, 'projects.json').projects[0].name, 'Projet hors ligne');
  env.app.stop();
});

test('champs personnalisés : définis par l’Administrateur, saisis dans le formulaire, affichés dans la fiche', async () => {
  const env = await adminWithData();
  env.app.router.navigate('/parametres/champs-personnalises');
  (await until(() => page(env).querySelector('[data-action="new-custom-field"]'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="label"]'), 'Centre de coût');
  typeInto(dlg.querySelector('[name="key"]'), 'cost_center');
  dlg.querySelector('[name="required"]').checked = true;
  dlg.querySelector('form').requestSubmit();
  await until(() => /Centre de coût/.test(page(env).textContent) && !dialog());
  assert.equal(disk(env, 'settings.json').customFields[0].key, 'cost_center');

  await openForm(env);
  typeInto(field(env, 'name'), 'Avec champ');
  typeInto(field(env, 'managerId'), env.manager.id, 'change');
  field(env, 'name').form.requestSubmit();
  await until(() => field(env, 'custom.cost_center').getAttribute('aria-invalid') === 'true');
  typeInto(field(env, 'custom.cost_center'), 'CC-42');
  field(env, 'name').form.requestSubmit();
  await until(() => env.app.router.current().path === '/projets/:id');
  await until(() => /Centre de coût/.test(page(env).textContent) && /CC-42/.test(page(env).textContent));
  assert.deepEqual(disk(env, 'projects.json').projects[0].custom, { cost_center: 'CC-42' });

  await switchRole(env, 'manager');
  env.app.router.navigate('/parametres/champs-personnalises');
  assert.equal(env.win.location.hash, '#/');
  clickEl(env.root.querySelector('[data-role="sync-status"]'));
  env.app.stop();
});

test('aucun texte « null » parasite dans la fiche projet ni dans la liste', async () => {
  const env = await adminWithData();
  const { project } = await seed(env);
  env.app.router.navigate(`/projets/${project.id}`);
  await until(() => page(env).querySelector('[role="tablist"]'));
  assert.doesNotMatch(page(env).textContent, /null/);
  env.app.router.navigate('/projets');
  await until(() => page(env).querySelector('tr[data-project-id]'));
  assert.doesNotMatch(page(env).textContent, /null/);
  env.app.stop();
});
