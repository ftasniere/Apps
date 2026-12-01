/**
 * Construction du fichier unique (JS + CSS inlinés) et de sa politique de sécurité du contenu (CSP).
 * La CSP autorise uniquement le script et la feuille de style PAR EMPREINTE SHA-256 : aucun autre script (injecté, en ligne
 * ou `javascript:`) ne s'exécute. Les attributs `style` restent permis (pas d'exécution de code) ; aucune connexion réseau.
 */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => resolve(root, p);
const hash = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

export function cspFor({ script, style }) {
  return [
    "default-src 'none'",
    `script-src ${hash(script)}`,
    `style-src-elem ${hash(style)}`,
    "style-src-attr 'unsafe-inline'",
    'img-src data: blob:',
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
  ].join('; ');
}

export async function buildHtml() {
  const [js, css] = await Promise.all([
    build({ entryPoints: [at('src/main.js')], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false }),
    build({ entryPoints: [at('assets/css/main.css')], bundle: true, minify: true, write: false }),
  ]);
  const script = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const style = css.outputFiles[0].text;

  const html = await readFile(at('index.html'), 'utf8');
  const linkTag = /<link rel="stylesheet" href="assets\/css\/main\.css" \/>/;
  const scriptTag = /<script type="module" src="src\/main\.js"><\/script>/;
  const charset = '<meta charset="utf-8" />';
  if (!linkTag.test(html) || !scriptTag.test(html) || !html.includes(charset))
    throw new Error('index.html : balises meta/link/script attendues introuvables.');

  // Fonctions de remplacement : évite l'interprétation des « $& » dans le code inliné.
  return html
    .replace(charset, () => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${cspFor({ script, style })}" />`)
    .replace(linkTag, () => `<style>${style}</style>`)
    .replace(scriptTag, () => `<script>${script}</script>`);
}
