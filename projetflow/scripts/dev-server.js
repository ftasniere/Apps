/**
 * Serveur de développement (sans dépendance) : écoute UNIQUEMENT sur 127.0.0.1 et ne sert que `index.html`, `src/` et `assets/`.
 * Ni `.git`, ni `.claude`, ni `node_modules`, ni `tests`, ni `docs`, ni traversée de dossier (`..`, `%2e%2e`).
 * Développement uniquement : l'application livrée est `dist/projetflow.html`.
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const SERVED = [`${sep}src${sep}`, `${sep}assets${sep}`];

export function resolvePublicPath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.split(/[\\/]/).includes('..')) return null;
  const relative = decoded === '/' ? '/index.html' : decoded;
  const file = normalize(join(root, relative));
  if (file === join(root, 'index.html')) return file;
  return SERVED.some((prefix) => file.startsWith(join(root, prefix))) ? file : null;
}

export function createDevServer() {
  return http.createServer(async (req, res) => {
    const file = req.method === 'GET' || req.method === 'HEAD' ? resolvePublicPath(req.url ?? '/') : null;
    try {
      if (!file) throw new Error('hors périmètre');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Introuvable');
    }
  });
}

/** Démarre le serveur sur l'interface locale uniquement (port 0 = port libre). */
export const startDevServer = ({ port = 5173 } = {}) =>
  new Promise((resolveStart) => {
    const server = createDevServer();
    server.listen(port, '127.0.0.1', () => resolveStart(server));
  });

// Exécution directe : `npm run dev`.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 5173;
  startDevServer({ port }).then(() => console.log(`ProjetFlow (développement) : http://127.0.0.1:${port}/index.html`));
}
