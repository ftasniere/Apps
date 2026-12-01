/** Garde-fou « aucune donnée dupliquée ni stockée » : les services d'intégration ne contiennent aucune écriture de données métier. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIRS = ['src/modules/links', 'src/modules/search', 'src/modules/dashboard', 'src/modules/notifications'];
const CORE = ['src/core/global-search.js', 'src/core/notification-center.js', 'src/core/navigation.js'];
const FORBIDDEN = [/\.transact\(/, /engine\.update\(/, /writeAttachment/, /fileStore/, /indexedDB/, /localStorage/];

const files = [...DIRS.flatMap((d) => readdirSync(d).map((f) => join(d, f))), ...CORE].filter((f) => f.endsWith('.js'));

test('liens, recherche, tableaux de bord et notifications ne contiennent aucune écriture de données métier', () => {
  const offenders = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN) if (rule.test(text)) offenders.push(`${file} : ${rule}`);
  }
  assert.deepEqual(offenders, []);
  assert.ok(files.length >= 14, 'le garde-fou couvre bien les modules d’intégration');
});

test('seules les préférences locales (IndexedDB via le magasin injecté) sont écrites par les notifications', () => {
  const text = readFileSync('src/modules/notifications/notification-prefs.js', 'utf8');
  assert.match(text, /kv\.set\(/);
  const service = readFileSync('src/modules/notifications/unified-notification-service.js', 'utf8');
  assert.doesNotMatch(service, /repo\./);
});
