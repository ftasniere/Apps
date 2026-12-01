import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHtml } from '../../../scripts/build-lib.js';

/**
 * Garde-fous de la dépendance PptxGenJS dans le fichier unique : bibliothèque embarquée (aucun chargement externe), aucune
 * connexion réseau permise, et aucun code des dépendances vulnérables ou inutiles dans le navigateur (analyseurs d'images Node).
 */
test('le fichier construit embarque PptxGenJS, sans ressource externe, sans connexion réseau, sans analyseur d’images Node', async () => {
  const built = await buildHtml();
  const html = typeof built === 'string' ? built : built.html;
  assert.ok(html.includes('ppt/slides/slide'), 'PptxGenJS est embarquée dans le fichier unique');
  assert.match(html, /connect-src 'none'/, 'aucune connexion réseau autorisée : une image distante serait refusée');
  assert.equal(/<script[^>]+src=/i.test(html), false, 'aucun script externe');
  assert.equal(/<link[^>]+href=["']https?:/i.test(html), false, 'aucune feuille de style externe');
  for (const needle of ['image-size', 'ICNS', 'JXL', 'HEIF'])
    assert.equal(html.includes(needle), false, `${needle} : code Node/inutile absent du navigateur`);
  assert.equal(html.includes('new Worker('), false, 'aucun Worker (worker-src est interdit par la CSP)');
});
