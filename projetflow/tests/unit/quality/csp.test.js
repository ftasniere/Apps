import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildHtml, cspFor } from '../../../scripts/build-lib.js';

const sha = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

test('cspFor : empreintes du script et de la feuille de style, aucune autorisation générique', () => {
  const csp = cspFor({ script: 'console.log(1)', style: 'body{margin:0}' });
  assert.match(csp, new RegExp(`script-src ${sha('console.log(1)').replaceAll('+', '\\+')}`));
  assert.ok(csp.includes(`style-src-elem ${sha('body{margin:0}')}`));
  assert.doesNotMatch(csp, /(script-src|style-src-elem)[^;]*unsafe/);
  for (const forbidden of ["'unsafe-eval'", ' * ', 'http:', 'https:']) assert.ok(!csp.includes(forbidden), forbidden);
  for (const directive of [
    "default-src 'none'",
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    'img-src data: blob:',
    "style-src-attr 'unsafe-inline'",
  ])
    assert.ok(csp.includes(directive), directive);
});

test('le build contient la CSP et ses empreintes correspondent exactement au script et au style inlinés', async () => {
  const html = await buildHtml();
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/.exec(html);
  assert.ok(meta, 'balise meta CSP absente');
  const script = /<script>([\s\S]*)<\/script>/.exec(html)[1];
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
  assert.ok(meta[1].includes(`script-src ${sha(script)}`), 'empreinte du script');
  assert.ok(meta[1].includes(`style-src-elem ${sha(style)}`), 'empreinte de la feuille de style');
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script>'), 'la CSP précède le script');
  assert.equal((html.match(/<script/g) ?? []).length, 1, 'un seul script');
});
