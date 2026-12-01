/**
 * Build : produit dist/projetflow.html, un fichier unique (JS + CSS inlinés) qui s'ouvre en double-clic via file://
 * (les modules ES externes y sont bloqués par CORS), avec sa CSP. Aucune donnée n'est embarquée.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildHtml, root } from './build-lib.js';

const html = await buildHtml();
await mkdir(resolve(root, 'dist'), { recursive: true });
await writeFile(resolve(root, 'dist/projetflow.html'), html);
console.log(`dist/projetflow.html (${(html.length / 1024).toFixed(1)} Ko)`);
