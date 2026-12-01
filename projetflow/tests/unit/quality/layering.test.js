/**
 * R12 — Séparation des couches : la logique métier (`src/modules`) ne rend aucune interface (ni `ui/`, ni `core/dom.js`) ;
 * le noyau, la sécurité, les données et OneDrive ne dépendent jamais de `ui/`. Les vues vivent dans `src/ui/pages`.
 * (Le même contrôle est fait par ESLint ; ce test le garantit aussi hors de l'éditeur.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : f.endsWith('.js') ? [join(dir, f)] : []));
const importsOf = (file) =>
  [...readFileSync(file, 'utf8').matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+'([^']+)'/g)].map((m) =>
    resolve(dirname(file), m[1]),
  );
const root = resolve('src');

function violations(dir, forbidden) {
  const out = [];
  for (const file of walk(join('src', dir))) {
    for (const target of importsOf(file)) if (forbidden(target)) out.push(`${file} → ${target.replace(`${root}/`, 'src/')}`);
  }
  return out;
}
const inUi = (target) => target.startsWith(`${root}/ui/`);
const isDom = (target) => target === `${root}/core/dom.js`;

test('R12 : src/modules n’importe ni src/ui ni core/dom.js (aucune vue dans la logique métier)', () => {
  assert.deepEqual(
    violations('modules', (t) => inUi(t) || isDom(t)),
    [],
  );
});

test('R12 : core, security, data et onedrive ne dépendent pas de src/ui', () => {
  for (const dir of ['core', 'security', 'data', 'onedrive']) assert.deepEqual(violations(dir, inUi), [], dir);
});

test('R12 : data, onedrive et core ne dépendent pas de src/modules (dépendances vers le bas uniquement)', () => {
  const inModules = (target) => target.startsWith(`${root}/modules/`);
  // Dette connue (antérieure) : la valeur par défaut de la matrice de risques vit dans modules/governance. Ne pas en ajouter.
  const KNOWN = new Set(['src/data/repositories/governance-settings-repository.js → src/modules/governance/risk-matrix.js']);
  for (const dir of ['data', 'onedrive', 'core'])
    assert.deepEqual(
      violations(dir, inModules).filter((v) => !KNOWN.has(v)),
      [],
      dir,
    );
});
