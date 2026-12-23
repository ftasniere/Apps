// Assemble un unique dist/index.html à script classique : les modules ES sont bloqués en file://.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const { outputFiles } = await build({
  entryPoints: ['src/ui/app.tsx'], bundle: true, format: 'iife', target: 'chrome120',
  jsx: 'automatic', jsxImportSource: 'preact', minify: true, write: false, charset: 'utf8',
});
const js = outputFiles[0].text.replaceAll('</script', '<\\/script');
const css = await readFile('src/ui/style.css', 'utf8');
const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gestion de données — prototype P0</title>
<style>${css}</style></head>
<body><div id="app"></div><script>${js}</script></body></html>
`;
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
console.log(`dist/index.html : ${(html.length / 1024).toFixed(0)} Ko`);
