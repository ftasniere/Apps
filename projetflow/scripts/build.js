/**
 * Build : produit dist/projetflow.html, un fichier unique (JS + CSS inlinés)
 * qui s'ouvre en double-clic via file:// (les modules ES externes y sont
 * bloqués par CORS). Aucune donnée n'est embarquée.
 */
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => resolve(root, p);

const [js, css] = await Promise.all([
  build({ entryPoints: [at('src/main.js')], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false }),
  build({ entryPoints: [at('assets/css/main.css')], bundle: true, minify: true, write: false }),
]);

const script = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const style = css.outputFiles[0].text;

let html = await readFile(at('index.html'), 'utf8');
const linkTag = /<link rel="stylesheet" href="assets\/css\/main\.css" \/>/;
const scriptTag = /<script type="module" src="src\/main\.js"><\/script>/;
if (!linkTag.test(html) || !scriptTag.test(html)) throw new Error('index.html : balises link/script attendues introuvables.');

// Fonctions de remplacement : évite l'interprétation des « $& » dans le code inliné.
html = html.replace(linkTag, () => `<style>${style}</style>`).replace(scriptTag, () => `<script>${script}</script>`);

await mkdir(at('dist'), { recursive: true });
await writeFile(at('dist/projetflow.html'), html);
console.log(`dist/projetflow.html (${(html.length / 1024).toFixed(1)} Ko)`);
