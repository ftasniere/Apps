import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, until, typeInto } from '../../helpers/app.js';

test('M5 : la couleur de marque est publiée dans des variables dédiées, jamais dans les jetons de thème', async () => {
  const env = await adminWithData();
  const page = () => env.root.querySelector('main');
  env.app.router.navigate('/parametres');
  const form = await until(() => page().querySelector('form[aria-label="Paramètres généraux"]'), { label: 'formulaire' });
  typeInto(form.elements.primary, '#0b5a2a');
  form.requestSubmit();
  const confirm = await until(() => page().querySelector('[data-action="confirm-apply"]'), { label: 'aperçu' });
  confirm.click();
  const style = document.documentElement.style;
  await until(() => style.getPropertyValue('--brand-primary') === '#0b5a2a', { label: 'marque appliquée' });
  assert.equal(style.getPropertyValue('--color-primary'), '', 'le jeton de thème n’est pas écrasé (le mode sombre reste conforme)');
  assert.equal(style.getPropertyValue('--color-primary-hover'), '');
  assert.match(style.getPropertyValue('--brand-primary-hover'), /^#[0-9a-f]{6}$/);
  env.app.stop();
});
