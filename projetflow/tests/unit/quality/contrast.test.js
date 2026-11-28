import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contrastRatio } from '../../../src/modules/settings/config.js';

const css = readFileSync(new URL('../../../assets/css/tokens.css', import.meta.url), 'utf8');
const blocks = (() => {
  const dark = /@media \(prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/.exec(css)[1];
  const light = css.replace(/@media \(prefers-color-scheme: dark\) \{[\s\S]*$/, '');
  return { light: /:root \{([^}]*)\}/.exec(light)[1], dark };
})();
const vars = (text) => Object.fromEntries([...text.matchAll(/--([a-z-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]));
const theme = (name) => {
  const merged = name === 'dark' ? { ...vars(blocks.light), ...vars(blocks.dark) } : vars(blocks.light);
  const full = (v) => (/^#[0-9a-f]{3}$/i.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}` : v);
  const resolve = (v) => full(v.startsWith('var(') ? /,\s*(#[0-9a-f]{3,6})\)/i.exec(v)[1] : v); // valeur de repli (sans marque personnalisée)
  return (key) => resolve(merged[key]);
};

for (const name of ['light', 'dark']) {
  const t = theme(name);
  test(`jetons ${name} : texte, texte atténué, boutons et messages ≥ 4,5 : 1`, () => {
    const pairs = [
      ['text', 'bg'],
      ['text', 'surface'],
      ['text-muted', 'bg'],
      ['text-muted', 'surface'],
      ['on-primary', 'primary'],
      ['primary', 'surface'],
      ['info', 'info-bg'],
      ['success', 'success-bg'],
      ['warning', 'warning-bg'],
      ['danger', 'danger-bg'],
      ['danger', 'surface'],
    ].map(([a, b]) => [a, b].map((k) => `color-${k}`));
    for (const [fg, bg] of pairs)
      assert.ok(contrastRatio(t(fg), t(bg)) >= 4.5, `${name} : ${fg}/${bg} = ${contrastRatio(t(fg), t(bg)).toFixed(2)}`);
  });
  test(`jetons ${name} : bordure des champs ≥ 3 : 1 sur la surface et sur le fond (WCAG 1.4.11)`, () => {
    for (const bg of ['color-surface', 'color-bg'])
      assert.ok(
        contrastRatio(t('color-input-border'), t(bg)) >= 3,
        `${name} : bordure/${bg} = ${contrastRatio(t('color-input-border'), t(bg)).toFixed(2)}`,
      );
  });
}

test('marque personnalisée : appliquée au thème clair seulement ; le thème sombre garde ses jetons contrastés', () => {
  assert.match(blocks.light, /--color-primary:\s*var\(--brand-primary,/);
  assert.match(blocks.light, /--color-primary-hover:\s*var\(--brand-primary-hover,/);
  assert.doesNotMatch(blocks.dark, /--brand-/, 'aucune couleur de marque en thème sombre');
  assert.match(blocks.dark, /--color-primary:\s*#/);
});

test('les champs utilisent le jeton de bordure contrasté', () => {
  const components = readFileSync(new URL('../../../assets/css/components.css', import.meta.url), 'utf8');
  const input = /\.input \{[^}]*\}/.exec(components)[0];
  assert.match(input, /border:\s*1px solid var\(--color-input-border\)/);
});
