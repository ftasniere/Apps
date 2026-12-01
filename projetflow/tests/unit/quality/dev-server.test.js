import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { startDevServer } from '../../../scripts/dev-server.js';

const get = (port, path) =>
  new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      })
      .on('error', reject);
  });

test('V3 : le serveur de développement n’écoute que sur 127.0.0.1', async () => {
  const server = await startDevServer({ port: 0 });
  try {
    assert.equal(server.address().address, '127.0.0.1');
  } finally {
    await new Promise((done) => server.close(done));
  }
});

test('V3 : seuls index.html, src/ et assets/ sont servis (ni .git, ni .claude, ni node_modules, ni tests, ni traversée)', async () => {
  const server = await startDevServer({ port: 0 });
  const { port } = server.address();
  try {
    assert.equal(await get(port, '/'), 200);
    assert.equal(await get(port, '/index.html'), 200);
    assert.equal(await get(port, '/src/main.js'), 200);
    assert.equal(await get(port, '/assets/css/main.css'), 200);
    for (const path of [
      '/.git/config',
      '/.claude/settings.json',
      '/package.json',
      '/node_modules/jsdom/package.json',
      '/tests/helpers/app.js',
      '/scripts/build.js',
      '/src/../package.json',
      '/%2e%2e/package.json',
      '/src/%2e%2e/package.json',
      '/docs/security-review.md',
    ]) {
      assert.equal(await get(port, path), 404, path);
    }
  } finally {
    await new Promise((done) => server.close(done));
  }
});

test('V3 : le script npm « dev » utilise ce serveur local', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts.dev, 'node scripts/dev-server.js');
  assert.ok(!pkg.devDependencies['http-server'], 'http-server (écoute sur toutes les interfaces) n’est plus utilisé');
});
