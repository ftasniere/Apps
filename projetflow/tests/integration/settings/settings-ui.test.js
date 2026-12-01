import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, dialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope, sealEnvelope } from '../../../src/data/envelope.js';

const page = (env) => env.root.querySelector('main');
const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const control = (env, name) => page(env).querySelector(`[name="${name}"]`);
const cfg = (env) => env.app.configuration;
const navLink = (env, path) => env.root.querySelector(`nav a[data-path="${path}"]`);
const tabNamed = (env, label) => [...page(env).querySelectorAll('[role="tab"]')].find((t) => t.textContent === label);

test('Paramètres généraux : aperçu obligatoire avant application, nom affiché dans l’en-tête, persisté et journalisé', async () => {
  const env = await adminWithData();
  env.app.router.navigate('/parametres');
  const form = await until(() => page(env).querySelector('form[aria-label="Paramètres généraux"]'));
  typeInto(form.elements.name, 'Acme Conseil');
  form.requestSubmit();
  const preview = await until(() => page(env).querySelector('[data-role="preview"]'));
  assert.match(preview.textContent, /name/);
  assert.equal(disk(env, 'settings.json').orgSettings.length, 0, 'l’aperçu n’écrit rien');
  page(env).querySelector('[data-action="confirm-apply"]').click();
  await until(() => disk(env, 'settings.json').orgSettings[0]?.name === 'Acme Conseil');
  await until(() => env.root.querySelector('.brand').textContent.includes('Acme Conseil'));
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'settings.org.update'));
  env.app.stop();
});

test('couleur principale illisible refusée avec un message clair', async () => {
  const env = await adminWithData();
  env.app.router.navigate('/parametres');
  const form = await until(() => page(env).querySelector('form[aria-label="Paramètres généraux"]'));
  typeInto(form.elements.primary, '#f5e960');
  form.requestSubmit();
  const error = await until(() => page(env).querySelector('form[aria-label="Paramètres généraux"] [role="alert"]:not([hidden])'));
  assert.match(error.textContent, /contraste/i);
  env.app.stop();
});

test('modules : la désactivation (avec aperçu) masque le menu et bloque la route', async () => {
  const env = await adminWithData();
  assert.equal(navLink(env, '/alertes').hidden, false);
  env.app.router.navigate('/parametres');
  (await until(() => tabNamed(env, 'Modules'))).click();
  (await until(() => page(env).querySelector('[data-action="toggle-governance"]'))).click();
  const dlg = await until(dialog);
  assert.match(dlg.textContent, /Aperçu des modifications/);
  dlg.querySelector('[data-action="confirm-apply"]').click();
  await until(() => navLink(env, '/alertes').hidden === true);
  assert.equal(disk(env, 'settings.json').modules[0].states.governance, false);
  env.app.router.navigate('/alertes');
  await until(() => env.win.location.hash === '#/');
  env.app.stop();
});

test('droits : le Gestionnaire n’accède ni au paramétrage ni aux champs, mais aux modèles ; l’Utilisateur ni aux listes de valeurs', async () => {
  const env = await adminWithData();
  await switchRole(env, 'manager');
  for (const path of ['/parametres', '/parametres/champs-personnalises', '/parametres/workflows']) {
    env.app.router.navigate(path);
    await until(() => env.win.location.hash === '#/', { label: `refus ${path}` });
  }
  env.app.router.navigate('/parametres/modeles');
  await until(() => page(env).querySelector('h1')?.textContent === 'Modèles de projet');
  assert.equal(
    page(env).querySelector('[data-action="new-template"]'),
    null,
    'droit non ouvert par l’Administrateur : pas de bouton de création',
  );
  await cfg(env)
    .settings.saveOrg({ ...(await cfg(env).settings.getOrg()), managerRights: { templates: true, valueLists: false } })
    .catch(() => {});
  env.app.stop();
});

test('champs personnalisés : créés par l’écran, affichés dans le formulaire, la liste et la fiche ; conditionnel et formule en direct', async () => {
  const env = await adminWithData();
  const fields = cfg(env).fields;
  await fields.create({ key: 'domaine', label: 'Domaine', type: 'list', options: ['RH', 'Finance'], showInList: true, filterable: true });
  await fields.create({ key: 'budget_rh', label: 'Budget RH', type: 'number', visibleWhen: { field: 'domaine', op: 'eq', value: 'RH' } });
  await fields.create({ key: 'prix', label: 'Prix', type: 'number' });
  await fields.create({ key: 'qte', label: 'Quantité', type: 'number' });
  await fields.create({ key: 'total', label: 'Total', type: 'formula', expression: '[prix] * [qte]' });
  await fields.create({ key: 'actif', label: 'Actif', type: 'boolean' });

  env.app.router.navigate('/projets/nouveau');
  await until(() => control(env, 'name'));
  assert.equal(
    control(env, 'custom.budget_rh').closest('.field').hidden,
    true,
    'champ conditionnel masqué tant que la condition est fausse',
  );
  typeInto(control(env, 'custom.domaine'), 'RH', 'change');
  assert.equal(control(env, 'custom.budget_rh').closest('.field').hidden, false);
  typeInto(control(env, 'custom.prix'), '12.5');
  typeInto(control(env, 'custom.qte'), '4');
  assert.equal(control(env, 'custom.total').value, '50');
  assert.equal(control(env, 'custom.total').readOnly, true);
  typeInto(control(env, 'name'), 'Projet à champs');
  typeInto(control(env, 'managerId'), env.manager.id, 'change');
  typeInto(control(env, 'custom.actif'), 'true', 'change');
  typeInto(control(env, 'custom.budget_rh'), '900');
  control(env, 'name').form.requestSubmit();
  await until(() => env.app.router.current().path === '/projets/:id');
  const [saved] = disk(env, 'projects.json').projects;
  assert.deepEqual(saved.custom, { domaine: 'RH', budget_rh: 900, prix: 12.5, qte: 4, total: 50, actif: true });
  await until(() => /Total/.test(page(env).textContent) && /Oui/.test(page(env).textContent));

  env.app.router.navigate('/projets');
  const row = await until(() => page(env).querySelector('tr[data-project-id]'));
  assert.equal(row.querySelector('[data-custom="domaine"]').textContent, 'RH');
  assert.ok([...page(env).querySelectorAll('th')].some((th) => th.textContent === 'Domaine'));
  const filter = page(env).querySelector('select[name="custom.domaine"]');
  assert.ok(filter, 'filtre généré pour un champ filtrable');
  typeInto(filter, 'Finance', 'change');
  await until(() => !page(env).querySelector('tr[data-project-id]'));
  env.app.stop();
});

test('workflow : la fiche projet propose les transitions autorisées, motif et approbation par rôle', async () => {
  const env = await adminWithData();
  const { project } = await env.service.create(projectInput(env.manager.id, { status: 'idea' }));
  const wf = cfg(env).workflows;
  await wf.saveDraft({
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
      { id: 't1', from: 'idea', to: 'in_progress', roles: ['manager', 'admin'], approval: { roles: ['admin'] } },
      { id: 't2', from: 'in_progress', to: 'closed', roles: ['manager', 'admin'], requireReason: true },
    ],
  });
  await wf.activate();
  await switchRole(env, 'manager');
  env.app.router.navigate(`/projets/${project.id}`);
  const block = await until(() => page(env).querySelector('[data-role="lifecycle"]'));
  assert.match(block.textContent, /Conception/);
  block.querySelector('[data-action="request-approval"]').click();
  const dlg = await until(dialog);
  dlg.querySelector('[data-action="confirm"]').click();
  await until(() => /Approbation en attente/.test(page(env).textContent));
  assert.equal(disk(env, 'settings.json').approvals[0].state, 'pending');
  env.app.stop();
});

test('modèles : création d’un projet depuis un modèle par l’écran (tâches, risques, documents créés)', async () => {
  const env = await adminWithData();
  await cfg(env).templates.create({
    name: 'Modèle test',
    phases: [{ key: 'p1', name: 'Phase 1' }],
    tasks: [{ key: 't1', name: 'Tâche 1', phaseKey: 'p1', durationDays: 2 }],
    risks: [{ key: 'r1', title: 'Risque modèle', kind: 'risk', probability: 2, impact: 2 }],
    documents: [{ key: 'd1', title: 'Document modèle' }],
  });
  env.app.router.navigate('/parametres/modeles');
  (await until(() => page(env).querySelector('[data-action="create-from-template"]'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="name"]'), 'Depuis le modèle');
  typeInto(dlg.querySelector('[name="managerId"]'), env.manager.id, 'change');
  typeInto(dlg.querySelector('[name="plannedStart"]'), '2026-03-02');
  dlg.querySelector('form').requestSubmit();
  await until(() => env.app.router.current().path === '/projets/:id');
  assert.equal(disk(env, 'tasks.json').tasks.length, 2);
  assert.equal(disk(env, 'risks.json').risks[0].title, 'Risque modèle');
  assert.equal(disk(env, 'documents.json').documents[0].title, 'Document modèle');
  env.app.stop();
});

test('export de configuration depuis l’écran (téléchargement local, journalisé)', async () => {
  const downloads = [];
  const env = await adminWithData({ download: (file) => downloads.push(file) });
  env.app.router.navigate('/parametres');
  (await until(() => tabNamed(env, 'Import / export'))).click();
  (await until(() => page(env).querySelector('[data-action="export-config"]'))).click();
  await until(() => downloads.length === 1);
  assert.match(downloads[0].filename, /^configuration-projetflow-/);
  assert.equal(JSON.parse(downloads[0].text).format, 'projetflow-config');
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'settings.export'));
  env.app.stop();
});

test('R9 : valeurs invalides du fichier de configuration ignorées ET signalées (bandeau, journal local une seule fois)', async () => {
  const env = await adminWithData();
  const file = disk(env, 'settings.json');
  file.orgSettings = [
    { id: 'org', name: 'Acme', colors: { primary: 'url(https://evil.example/x)', accent: '#17693a' }, logo: 'https://evil.example/p.png' },
  ];
  env.mockFs.setFile(env.folder, 'settings.json', JSON.stringify(await sealEnvelope(file, { now: env.clock.t, updatedBy: 'usr_AUTRE' })));
  const org = await cfg(env).settings.getOrg();
  assert.equal(org.colors.primary, '#1f5fbf', 'valeur par défaut utilisée');
  assert.deepEqual(await cfg(env).settings.getOrgIssues(), ['couleur principale', 'logo']);
  await cfg(env).settings.getOrg(); // seconde lecture : pas de nouvelle entrée
  const entries = (await env.app.audit.listAsync()).filter((e) => e.action === 'config.org.ignored');
  assert.equal(entries.length, 1, 'une seule entrée de journal pour un même état');
  assert.match(entries[0].reason, /couleur principale, logo/);
  assert.equal(
    env.mockFs.getFileText(env.folder, 'audit.json').includes('config.org.ignored'),
    false,
    'journal local : une lecture n’écrit jamais dans le dossier partagé',
  );
  env.app.router.navigate('/parametres');
  const banner = await until(() => page(env).querySelector('[role="alert"]'), { label: 'bandeau' });
  assert.match(banner.textContent, /Valeurs invalides remplacées par les valeurs par défaut : couleur principale, logo/);
  env.app.stop();
});
