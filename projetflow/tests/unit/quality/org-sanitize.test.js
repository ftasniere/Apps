import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ORG, resolveOrg } from '../../../src/modules/settings/config.js';

test('V4 : une identité visuelle altérée dans le fichier est ramenée aux valeurs par défaut à la lecture', () => {
  const org = resolveOrg({
    name: 'Acme',
    colors: { primary: 'url(https://evil.example/x)', accent: 'red; background:url(x)' },
    logo: 'https://evil.example/pixel.png',
  });
  assert.equal(org.colors.primary, DEFAULT_ORG.colors.primary);
  assert.equal(org.colors.accent, DEFAULT_ORG.colors.accent);
  assert.equal(org.logo, undefined, 'un logo qui n’est pas une image intégrée est ignoré');
  assert.equal(org.name, 'Acme', 'les valeurs valides sont conservées');
});

test('V4 : logo SVG actif ou couleur illisible refusés ; valeurs valides conservées', () => {
  const svg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')}`;
  assert.equal(resolveOrg({ logo: svg }).logo, undefined);
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const ok = resolveOrg({ colors: { primary: '#0b5a2a', accent: '#17693a' }, logo: png });
  assert.deepEqual([ok.colors.primary, ok.colors.accent, ok.logo], ['#0b5a2a', '#17693a', png]);
  assert.equal(
    resolveOrg({ colors: { primary: '#ffff00' } }).colors.primary,
    DEFAULT_ORG.colors.primary,
    'contraste insuffisant avec le blanc',
  );
});

test('V4 : les droits des gestionnaires ne prennent que des booléens', () => {
  const org = resolveOrg({ managerRights: { templates: 'oui', lists: { x: 1 } } });
  for (const value of Object.values(org.managerRights)) assert.equal(typeof value, 'boolean');
});

test('R9 : les valeurs ignorées sont signalées (couleurs, logo, droits), jamais remplacées en silence', async () => {
  const { inspectOrg } = await import('../../../src/modules/settings/config.js');
  assert.deepEqual(inspectOrg({ name: 'Acme' }).issues, [], 'configuration saine : aucun signalement');
  const { org, issues } = inspectOrg({
    colors: { primary: 'url(https://evil.example/x)', accent: 'rouge' },
    logo: 'https://evil.example/pixel.png',
    managerRights: { templates: 'oui' },
  });
  assert.equal(org.logo, undefined);
  assert.deepEqual(issues, ['couleur principale', 'couleur d’accent', 'logo', 'droit « templates »']);
});
