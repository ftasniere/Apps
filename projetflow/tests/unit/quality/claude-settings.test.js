import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const settings = JSON.parse(readFileSync(new URL('../../../.claude/settings.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
const { allow, ask, deny } = settings.permissions;

test('V6 : la configuration .claude ne peut pas être modifiée par l’assistant et protège les secrets hors projet', () => {
  for (const rule of [
    'Edit(.claude/**)',
    'Edit(./.claude/**)',
    'Read(~/.ssh/**)',
    'Read(~/.aws/**)',
    'Read(./.env)',
    'Read(./.env.*)',
    'Read(./**/*.pem)',
    'Read(./**/*.key)',
  ])
    assert.ok(deny.includes(rule), `deny doit contenir ${rule}`);
});

test('V6 : les scripts npm autorisés sont listés (pas de « npm run * »)', () => {
  assert.ok(!allow.includes('Bash(npm run *)'));
  const listed = allow.filter((r) => r.startsWith('Bash(npm run ')).map((r) => r.slice('Bash(npm run '.length, -1));
  assert.ok(listed.length > 0);
  for (const name of listed) {
    const known = name.endsWith('*')
      ? Object.keys(pkg.scripts).some((script) => script.startsWith(name.slice(0, -1)))
      : Object.hasOwn(pkg.scripts, name);
    assert.ok(known, `script inconnu : ${name}`);
  }
  assert.ok(!listed.includes('dev'), '« dev » démarre un serveur : à demander, pas à autoriser d’office');
  assert.ok(!listed.includes('format'), '« format » écrit dans les fichiers : à demander');
});

test('V6 : les actions sortantes restent soumises à confirmation ou refusées', () => {
  for (const rule of ['Bash(git push*)', 'Bash(git commit*)']) assert.ok(ask.includes(rule));
  for (const rule of ['Bash(git push --force*)', 'Bash(git reset --hard*)', 'Bash(rm -rf*)', 'Bash(curl*)', 'Bash(wget*)'])
    assert.ok(deny.includes(rule));
});
