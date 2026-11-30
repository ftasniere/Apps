/** Navigation transverse (jsdom) : menu par profil, routes par profil, recherche globale, fil d'Ariane, cloche, notifications, liens contextuels. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, switchRole, until, typeInto, topDialog } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';

const page = (env) => env.root.querySelector('main');
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

async function world() {
  const env = await adminWithData();
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const g = env.app.governance;
  const risk = await g.risks.create(project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  const decision = await g.decisions.create(project.id, { subject: 'Choisir le fournisseur d’hébergement' });
  const doc = await env.app.documents.service.create({
    projectId: project.id,
    title: 'Cahier des charges fournisseur',
    type: 'charter',
    authorId: env.manager.id,
  });
  return { ...env, project, risk, decision, doc };
}

test('menu : groupes Pilotage, Collaboration, Paramétrage ; entrées selon le profil (Utilisateur, Gestionnaire, Administrateur)', async () => {
  const env = await world();
  const visible = () => [...env.root.querySelectorAll('nav a[data-path]')].filter((a) => !a.hidden).map((a) => a.dataset.path);
  const groups = () => [...env.root.querySelectorAll('.nav__group:not([hidden]) .nav__group-label')].map((e) => e.textContent);
  assert.deepEqual(groups(), ['Pilotage', 'Collaboration', 'Paramétrage']);
  for (const p of ['/projets', '/documents', '/communication', '/methodes', '/meteo', '/parametres/methodes', '/parametres/utilisateurs'])
    assert.ok(visible().includes(p), `admin : ${p}`);
  await switchRole(env, 'manager');
  assert.ok(visible().includes('/methodes') && visible().includes('/meteo'));
  assert.ok(!visible().includes('/parametres/methodes'), 'taxonomie : Administrateur seulement');
  assert.ok(!visible().includes('/parametres/utilisateurs'));
  await switchRole(env, 'user');
  assert.ok(visible().includes('/methodes') && visible().includes('/documents'));
  assert.ok(!visible().includes('/parametres/methodes') && !visible().includes('/parametres/utilisateurs'));
  assert.equal(env.root.querySelector('nav[aria-label="Navigation principale"]').tagName, 'NAV');
  env.app.stop();
});

test('routes : accès refusé aux profils non autorisés (Gestionnaire, puis Utilisateur), redirection vers l’accueil', async () => {
  const env = await world();
  await switchRole(env, 'manager');
  env.app.router.navigate('/methodes/nouvelle');
  assert.equal(env.win.location.hash, '#/methodes/nouvelle');
  env.app.router.navigate('/parametres/methodes');
  assert.equal(env.win.location.hash, '#/');
  await switchRole(env, 'user');
  for (const path of ['/methodes/nouvelle', '/parametres/methodes', '/parametres/utilisateurs']) {
    env.app.router.navigate(path);
    assert.equal(env.win.location.hash, '#/', `Utilisateur : ${path}`);
  }
  env.app.router.navigate('/recherche?q=test');
  assert.ok(env.win.location.hash.startsWith('#/recherche'), 'la recherche est ouverte à tous les profils');
  env.app.stop();
});

test('recherche globale : champ de l’en-tête, raccourci « / », résultats multi-objets, filtre par type, ouverture directe avec mise en évidence', async () => {
  const env = await world();
  const input = env.root.querySelector('form[role="search"] input[name="q"]');
  assert.ok(input);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, input, 'le raccourci place le focus dans le champ');
  typeInto(input, 'fournisseur');
  input.form.requestSubmit();
  await until(() => page(env).querySelector('.search-result'), { label: 'résultats' });
  assert.equal(env.win.location.hash, '#/recherche?q=fournisseur');
  const types = [...page(env).querySelectorAll('.search-result [class*="badge"]')].map((b) => b.textContent);
  for (const t of ['Risque', 'Décision', 'Document']) assert.ok(types.includes(t), t);
  assert.match(page(env).querySelector('[data-role="result-count"]').textContent, /\d+ résultat\(s\) pour « fournisseur »/);
  assert.ok(page(env).querySelector('.search-result mark'), 'termes en évidence');
  // Filtre par type : l'URL porte le filtre et la liste se restreint.
  click(page(env).querySelector('input[name="type.risk"]'));
  await until(() => env.win.location.hash.includes('types=risk'), { label: 'filtre dans l’URL' });
  await until(
    () =>
      page(env).querySelectorAll('.search-result').length > 0 &&
      [...page(env).querySelectorAll('.search-result')].every((r) => r.dataset.entity.startsWith('risk:')),
    {
      label: 'liste filtrée',
    },
  );
  // Ouverture directe : le lien conduit à la page du projet et met l'objet en évidence.
  const open = page(env).querySelector('.search-result a');
  assert.ok(open.getAttribute('href').includes(`/projets/${env.project.id}/gouvernance/risques?focus=risk%3A${env.risk.id}`));
  env.app.router.navigate(open.getAttribute('href').slice(1));
  const card = await until(() => page(env).querySelector(`[data-risk="${env.risk.id}"].is-focused`), { label: 'risque mis en évidence' });
  assert.equal(document.activeElement, card);
  env.app.stop();
});

test('recherche : états vide, trop courte et sans résultat ; contenu hostile affiché en texte', async () => {
  const env = await world();
  await env.app.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: '<img src=x onerror=alert(1)> Sécurité',
    probability: 2,
    impact: 2,
    ownerId: env.manager.id,
  });
  env.app.router.navigate('/recherche');
  await until(() => page(env).querySelector('.empty'), { label: 'état vide' });
  assert.match(page(env).textContent, /au moins 2 caractères/);
  env.app.router.navigate('/recherche?q=zzzintrouvable');
  await until(() => page(env).querySelector('[data-role="empty"]'), { label: 'aucun résultat' });
  env.app.router.navigate('/recherche?q=securite');
  await until(() => page(env).querySelector('.search-result'), { label: 'résultat' });
  assert.equal(page(env).querySelector('.search-result img'), null);
  assert.match(page(env).textContent, /<img src=x onerror=alert\(1\)>/);
  env.app.stop();
});

test('fil d’Ariane : parents cliquables, nom du projet, page courante marquée', async () => {
  const env = await world();
  env.app.router.navigate(`/projets/${env.project.id}/gouvernance/risques`);
  await until(() => [...env.root.querySelectorAll('.breadcrumb__item')].some((i) => i.textContent === 'Refonte du portail interne'), {
    label: 'nom du projet',
  });
  const items = [...env.root.querySelectorAll('.breadcrumb__item')];
  assert.equal(items[0].textContent, 'Accueil');
  assert.equal(items.at(-1).querySelector('[aria-current="page"]') !== null, true);
  assert.equal(items.at(-1).querySelector('a'), null);
  assert.equal(items[1].querySelector('a').getAttribute('href'), '#/projets');
  assert.equal(env.root.querySelector('nav[aria-label="Fil d’Ariane"]').hidden, false);
  env.app.router.navigate('/');
  assert.equal(env.root.querySelector('nav[aria-label="Fil d’Ariane"]').hidden, true, 'pas de fil sur l’accueil');
  env.app.stop();
});

test('cloche et centre de notifications : compteur accessible, panneau, lecture, filtres et préférences', async () => {
  const env = await world();
  const bell = env.root.querySelector('button.bell');
  await until(() => /non lue/.test(bell.getAttribute('aria-label')) && !bell.getAttribute('aria-label').includes('aucune'), {
    label: 'compteur',
  });
  assert.match(bell.getAttribute('aria-label'), /Notifications : \d+ non lue\(s\), dont \d+ critique\(s\)/);
  click(bell);
  const panel = await until(
    () => (env.root.querySelector('.bell__panel:not([hidden]) .bell__item') ? env.root.querySelector('.bell__panel') : null),
    { label: 'panneau' },
  );
  assert.equal(bell.getAttribute('aria-expanded'), 'true');
  assert.match(panel.textContent, /Risque critique/);
  bell.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(panel.hidden, true);
  env.app.router.navigate('/notifications');
  await until(() => page(env).querySelector('table tbody tr td strong'), { label: 'liste' });
  assert.match(page(env).querySelector('[data-role="unread-count"]').textContent, /\d+ non lue\(s\) sur \d+/);
  const before = Number(/(\d+) non lue/.exec(page(env).querySelector('[data-role="unread-count"]').textContent)[1]);
  click(page(env).querySelector('[data-action="mark-read"]'));
  await until(() => Number(/(\d+) non lue/.exec(page(env).querySelector('[data-role="unread-count"]').textContent)[1]) === before - 1, {
    label: 'une lue',
  });
  // Préférences : une catégorie masquée disparaît.
  const prefs = page(env).querySelector('form[aria-label="Préférences de notification"]');
  prefs.elements.risk_critical.checked = false;
  prefs.requestSubmit();
  await until(() => !/Risque critique/.test(page(env).querySelector('table').textContent), { label: 'catégorie masquée' });
  click(page(env).querySelector('[data-action="mark-all-read"]') ?? bell);
  env.app.stop();
});

test('liens contextuels : « Liens et méthodes » d’un risque liste documents liés et méthodes, ouverture directe', async () => {
  const env = await world();
  await env.app.documents.links.link(env.doc.id, { type: 'risk', id: env.risk.id });
  env.app.router.navigate(`/projets/${env.project.id}/gouvernance/risques`);
  const trigger = await until(() => page(env).querySelector(`[data-risk="${env.risk.id}"] [data-action="open-links"]`), {
    label: 'bouton',
  });
  assert.match(trigger.getAttribute('aria-label'), /Liens et méthodes : Fournisseur défaillant/);
  click(trigger);
  const dlg = await until(() => topDialog()?.querySelector('[data-role="related"]') && topDialog(), { label: 'panneau de liens' });
  const links = [...dlg.querySelectorAll('[data-role="related"] a')];
  assert.ok(
    links.some((a) => a.textContent === 'Cahier des charges fournisseur' && a.getAttribute('href') === `#/documents/${env.doc.id}`),
  );
  assert.ok(dlg.querySelector('[data-role="recommendation-panel"]'));
  env.app.stop();
});
