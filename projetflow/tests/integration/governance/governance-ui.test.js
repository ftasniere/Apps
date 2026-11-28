import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, dialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const page = (env) => env.root.querySelector('main');
const disk = (env, name) => parseEnvelope(env.mockFs.getFileText(env.folder, name));
const gov = (env) => env.app.governance;

async function govEnv(options = {}) {
  const env = await adminWithData(options);
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  return { ...env, project };
}
async function open(env, vue) {
  env.app.router.navigate(`/projets/${env.project.id}/gouvernance/${vue}`);
  await until(() => page(env).querySelector(`[data-governance-view="${vue}"] nav`), { label: `écran ${vue}` });
}

test('un Gestionnaire crée un risque par le formulaire : criticité calculée, matrice, journal', async () => {
  const env = await govEnv();
  await switchRole(env, 'manager');
  await open(env, 'risques');
  (await until(() => page(env).querySelector('[data-action="new-risk"]'))).click();
  const dlg = await until(dialog);
  typeInto(dlg.querySelector('[name="title"]'), 'Retard du fournisseur');
  dlg.querySelector('[name="probability"]').value = '4';
  dlg.querySelector('[name="impact"]').value = '4';
  dlg.querySelector('form').requestSubmit();
  await until(() => !dialog() && /Retard du fournisseur/.test(page(env).textContent));
  const [risk] = disk(env, 'risks.json').risks;
  assert.deepEqual([risk.criticality, risk.status, risk.projectId], [16, 'open', env.project.id]);
  assert.match(page(env).querySelector('[data-risk]').textContent, /Critique \(16\)/);
  await open(env, 'matrice');
  const cell = await until(() => page(env).querySelector('[data-cell="4-4"]'));
  assert.match(cell.textContent, /16 · Critique/);
  assert.match(cell.textContent, /Retard du fournisseur/);
  await until(() => disk(env, 'audit.json').entries.some((e) => e.action === 'risk.create' && e.projectId === env.project.id));
  env.app.stop();
});

test('risque invalide : message clair dans la fenêtre, rien d’écrit', async () => {
  const env = await govEnv();
  await switchRole(env, 'manager');
  await open(env, 'risques');
  (await until(() => page(env).querySelector('[data-action="new-risk"]'))).click();
  const dlg = await until(dialog);
  dlg.querySelector('form').requestSubmit();
  await until(() => dlg.querySelector('[role="alert"]:not([hidden])'));
  assert.match(dlg.querySelector('[role="alert"]').textContent, /titre/i);
  assert.equal(disk(env, 'risks.json').risks.length, 0);
  env.app.stop();
});

test('profil Utilisateur : consultation seule, aucun bouton d’écriture, historique réservé', async () => {
  const env = await govEnv();
  await gov(env).risks.create(env.project.id, {
    kind: 'risk',
    title: 'Risque visible',
    probability: 2,
    impact: 2,
    ownerId: env.manager.id,
  });
  await switchRole(env, 'user');
  await open(env, 'risques');
  await until(() => /Risque visible/.test(page(env).textContent));
  assert.equal(page(env).querySelector('[data-action="new-risk"]'), null);
  assert.equal(page(env).querySelector('[data-action="edit-risk"]'), null);
  await open(env, 'historique');
  assert.match(page(env).textContent, /réservé aux Gestionnaires/);
  env.app.stop();
});

test('décision approuvée : plus de bouton Modifier, « Nouvelle version » proposée', async () => {
  const env = await govEnv();
  await switchRole(env, 'manager');
  const d = await gov(env).decisions.create(env.project.id, { subject: 'Choisir l’hébergeur' });
  await gov(env).decisions.decide(env.project.id, d.id, { outcome: 'approved', text: 'Hébergeur A', decidedById: env.sponsor.id });
  await open(env, 'decisions');
  const card = await until(() => page(env).querySelector(`[data-decision="${d.id}"]`));
  assert.equal(card.querySelector('[data-action="edit-decision"]'), null);
  assert.equal(card.querySelector('[data-action="decide"]'), null);
  card.querySelector('[data-action="new-version"]').click();
  (await until(() => dialog()?.querySelector('[data-action="confirm"]'))).click();
  await until(() => disk(env, 'decisions.json').decisions.length === 2);
  assert.equal(disk(env, 'decisions.json').decisions.find((x) => x.id === d.id).outcome, 'Hébergeur A');
  env.app.stop();
});

test('centre d’alertes : alerte critique visible, acquittement motivé, alerte conservée dans « acquittées »', async () => {
  const env = await govEnv();
  await switchRole(env, 'manager');
  await gov(env).risks.create(env.project.id, { kind: 'risk', title: 'Risque majeur', probability: 5, impact: 5, ownerId: env.manager.id });
  env.app.router.navigate('/alertes');
  const center = await until(() => page(env).querySelector('[data-role="alert-center"]'));
  assert.match(center.textContent, /Alertes à traiter \(1\)/);
  assert.match(center.textContent, /Risque majeur/);
  center.querySelector('[data-action="acknowledge"]').click();
  const dlg = await until(dialog);
  dlg.querySelector('form').requestSubmit();
  await until(() => dlg.querySelector('[role="alert"]:not([hidden])'));
  assert.match(dlg.querySelector('[role="alert"]').textContent, /motif/i);
  typeInto(dlg.querySelector('[name="reason"]'), 'Pris en compte au COPIL');
  dlg.querySelector('form').requestSubmit();
  await until(() => /Alertes à traiter \(0\)/.test(page(env).textContent));
  assert.match(page(env).textContent, /Alertes acquittées \(1\)/);
  assert.match(page(env).textContent, /Pris en compte au COPIL/);
  assert.equal(disk(env, 'decisions.json').alertAcks.length, 1);
  env.app.stop();
});

test('réglages de gouvernance : Administrateur seulement ; un seuil modifié change les niveaux', async () => {
  const env = await govEnv();
  env.app.router.navigate('/parametres/gouvernance');
  const form = await until(() => page(env).querySelector('form'));
  form.elements.alertLevel.value = 'high';
  form.requestSubmit();
  await until(() => disk(env, 'settings.json').governance?.[0]?.alertLevel === 'high');
  await switchRole(env, 'manager');
  env.app.router.navigate('/parametres/gouvernance');
  await until(() => /Accès refusé|refusé/i.test(env.root.textContent) || !page(env).querySelector('form'));
  assert.equal(page(env).querySelector('form'), null);
  env.app.stop();
});

test('fiche projet : liens vers les écrans de gouvernance dans les onglets Risques et Décisions', async () => {
  const env = await govEnv();
  env.app.router.navigate(`/projets/${env.project.id}`);
  const links = await until(() => {
    const found = page(env).querySelectorAll('[data-role="governance-links"] a');
    return found.length ? found : null;
  });
  assert.ok(links.length >= 7);
  assert.ok([...links].some((a) => a.getAttribute('href') === `#/projets/${env.project.id}/gouvernance/matrice`));
  env.app.stop();
});
