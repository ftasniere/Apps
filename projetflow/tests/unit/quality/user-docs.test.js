/**
 * Documentation utilisateur : garde-fou contre la dérive. Chaque message cité entre « » dans les guides doit exister dans le code
 * (aucune fonctionnalité ni formulation inventée) et les liens internes (fichiers et ancres) doivent être valides.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DOCS = ['user-guide', 'admin-guide', 'faq', 'onboarding-checklist'];
const read = (file) => readFileSync(file, 'utf8');
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : f.endsWith('.js') ? [join(dir, f)] : []));
const norm = (s) =>
  s
    .replace(/[’‘]/g, "'")
    .replace(/\u00a0/g, ' ')
    .replace(/\\'/g, "'")
    .replace(/\s+/g, ' ')
    .toLowerCase();
const source = norm(walk('src').map(read).join('\n'));

// Expressions citées qui ne viennent pas de l'application : fonction du système, libellé générique, légende de ce guide.
const NOT_APP_TEXT = new Set([
  'toujours conserver sur cet appareil',
  'à la demande',
  'toute personne',
  '🖼️ capture à insérer',
  '**qui peut ?**',
]);
// Gabarits avec variable (« n fichier(s) », « x », « 1 en attente ») : la partie fixe est vérifiée ailleurs.
const isTemplate = (text) => /(^|[\s(«])(n|x|a → b|\d+)([\s)»]|$)/i.test(text);

test('les messages cités entre « » dans les guides existent dans le code', () => {
  const missing = [];
  for (const doc of DOCS) {
    for (const m of read(`docs/${doc}.md`).matchAll(/«\s?([^»\n]{12,200}?)\s?»/g)) {
      for (const part of m[1]
        .split(/…|\.\.\./)
        .map((p) => p.trim().replace(/\.$/, ''))
        .filter((p) => p.length >= 10)) {
        if (NOT_APP_TEXT.has(norm(part))) continue;
        if (isTemplate(part)) continue;
        if (!source.includes(norm(part))) missing.push(`${doc} : ${part}`);
      }
    }
  }
  assert.deepEqual(missing, [], 'messages absents du code (corriger le guide ou le code)');
});

test('les liens internes des guides pointent vers un fichier et une ancre existants', () => {
  const slug = (h) =>
    h
      .trim()
      .toLowerCase()
      .replace(/[`*_]/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s/g, '-');
  const anchorsOf = (file) => new Set([...read(file).matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => slug(m[1])));
  const broken = [];
  for (const doc of DOCS) {
    const text = read(`docs/${doc}.md`).replace(/`[^`]*`/g, ''); // les exemples en code ne sont pas des liens
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^https?:/.test(m[1])) continue;
      const [path, hash] = m[1].split('#');
      const file = path ? `docs/${path}` : `docs/${doc}.md`;
      if (!existsSync(file)) broken.push(`${doc} : fichier absent ${m[1]}`);
      else if (hash && !anchorsOf(file).has(hash)) broken.push(`${doc} : ancre absente ${m[1]}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('chaque guide annonce ses espaces réservés de capture et le dossier d’images existe', () => {
  assert.ok(existsSync('docs/images'));
  for (const doc of ['user-guide', 'admin-guide']) assert.match(read(`docs/${doc}.md`), /CAPTURE À INSÉRER/);
});

test('R11 : les fichiers ou dossiers de tests cités dans les documents existent', () => {
  const docs = readdirSync('docs').filter((f) => f.endsWith('.md'));
  const missing = [];
  for (const doc of docs) {
    for (const m of read(`docs/${doc}`).matchAll(/`((?:tests\/)?(?:unit|integration|e2e)\/[A-Za-z0-9_./-]+)`/g)) {
      const path = m[1].replace(/^tests\//, '');
      const candidates = [path, `${path}.test.js`, `${path}.spec.js`].map((p) => `tests/${p}`);
      if (!candidates.some((p) => existsSync(p))) missing.push(`${doc} : ${m[1]}`);
    }
  }
  assert.deepEqual(missing, [], 'chemins de tests cités mais absents');
});
