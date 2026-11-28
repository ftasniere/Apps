import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, bootstrapAdminViaUi, until } from '../../helpers/app.js';

const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((el) => el.textContent);
const refused = () => alerts().filter((text) => /Accès refusé/.test(text));

test('R7 : se déconnecter depuis une page réservée revient à l’accueil SANS message d’erreur « Accès refusé »', async () => {
  const env = await boot();
  await bootstrapAdminViaUi(env, { login: 'admin.garde' });
  env.app.router.navigate('/parametres/utilisateurs');
  await until(() => env.root.querySelector('main table'), { label: 'page Utilisateurs' });
  await env.app.auth.logout();
  await until(() => env.root.querySelector('main h1')?.textContent === 'Bienvenue dans ProjetFlow', { label: 'retour à l’accueil' });
  assert.deepEqual(refused(), [], 'aucune erreur : l’utilisateur n’a rien fait de fautif');
  assert.match(document.body.textContent, /Vous êtes déconnecté/);
  env.app.stop();
});

test('R7 : une navigation volontaire vers une page interdite affiche toujours l’erreur et redirige', async () => {
  const env = await boot();
  env.app.router.navigate('/parametres/utilisateurs'); // profil Utilisateur
  await until(() => refused().length > 0, { label: 'message d’erreur' });
  assert.equal(env.root.querySelector('main h1')?.textContent, 'Bienvenue dans ProjetFlow');
  env.app.stop();
});
