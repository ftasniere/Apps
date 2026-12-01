import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ORG,
  DEFAULT_THRESHOLDS,
  MODULES,
  validateOrg,
  validateLogo,
  validateThresholds,
  validateModules,
  isModuleEnabled,
  contrastRatio,
  diffConfig,
  checkConfig,
  buildBundle,
  parseBundle,
} from '../../../src/modules/settings/config.js';

test('valeurs par défaut valides', () => {
  assert.deepEqual(validateOrg(DEFAULT_ORG), {});
  assert.deepEqual(validateThresholds(DEFAULT_THRESHOLDS), {});
  assert.deepEqual(validateModules({}), {});
});

test('organisation : nom, couleurs, langue, fuseau, devise, format de date, jours ouvrés', () => {
  const bad = (patch) => validateOrg({ ...DEFAULT_ORG, ...patch });
  assert.ok(bad({ name: ' ' }).name);
  assert.ok(bad({ name: 'x'.repeat(81) }).name);
  assert.ok(bad({ language: 'xx' }).language);
  assert.ok(bad({ timezone: 'Mars/Olympus' }).timezone);
  assert.deepEqual(bad({ timezone: 'America/Montreal' }), {});
  assert.ok(bad({ currency: 'euro' }).currency);
  assert.ok(bad({ dateFormat: 'AAAA' }).dateFormat);
  assert.ok(bad({ weekdays: [] }).weekdays);
  assert.ok(bad({ weekdays: [1, 1, 2] }).weekdays);
  assert.ok(bad({ weekdays: [7] }).weekdays);
  assert.deepEqual(bad({ weekdays: [0, 1, 2, 3, 4, 5, 6] }), {});
});

test('couleurs : format #rrggbb et contraste suffisant du texte blanc sur la couleur principale (accessibilité)', () => {
  assert.ok(contrastRatio('#000000', '#ffffff') > 20.9);
  assert.ok(validateOrg({ ...DEFAULT_ORG, colors: { ...DEFAULT_ORG.colors, primary: 'bleu' } })['colors.primary']);
  assert.match(validateOrg({ ...DEFAULT_ORG, colors: { ...DEFAULT_ORG.colors, primary: '#f5e960' } })['colors.primary'], /contraste/i);
  assert.deepEqual(validateOrg({ ...DEFAULT_ORG, colors: { ...DEFAULT_ORG.colors, primary: '#1f5fbf' } }), {});
});

test('logo : image intégrée de 256 Ko maximum, PNG/JPEG/SVG ; SVG actif refusé', () => {
  const png = `data:image/png;base64,${'A'.repeat(100)}`;
  assert.deepEqual(validateLogo(png), {});
  assert.ok(validateLogo('https://exemple.test/logo.png').logo, 'pas de lien externe');
  assert.ok(validateLogo('data:text/html;base64,AAAA').logo);
  assert.match(validateLogo(`data:image/png;base64,${'A'.repeat(400_000)}`).logo, /256/);
  const svg = (body) =>
    `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`).toString('base64')}`;
  assert.deepEqual(validateLogo(svg('<circle r="5"/>')), {});
  assert.ok(validateLogo(svg('<script>alert(1)</script>')).logo);
  assert.ok(validateLogo(svg('<circle onclick="x()" r="5"/>')).logo);
  assert.ok(validateLogo(svg('<image href="https://exemple.test/x.png"/>')).logo);
  assert.equal(validateOrg({ ...DEFAULT_ORG, logo: undefined }).logo, undefined);
});

test('modules : le noyau (projets, paramétrage) ne se désactive pas ; l’état par défaut est « actif »', () => {
  assert.deepEqual(
    MODULES.filter((m) => m.core).map((m) => m.code),
    ['projects', 'settings'],
  );
  assert.equal(isModuleEnabled({}, 'planning'), true);
  assert.equal(isModuleEnabled({ planning: false }, 'planning'), false);
  assert.equal(isModuleEnabled({ projects: false }, 'projects'), true, 'un module du noyau est toujours actif');
  assert.ok(validateModules({ projects: false }).projects);
  assert.ok(validateModules({ inconnu: false }).inconnu);
});

test('seuils d’alerte : budget, planning, avancement', () => {
  const bad = (patch) => validateThresholds({ ...DEFAULT_THRESHOLDS, ...patch });
  assert.ok(bad({ budget: { warningPercent: 120, criticalPercent: 100 } }).budget, 'avertissement ≤ critique');
  assert.ok(bad({ budget: { warningPercent: 0, criticalPercent: 100 } }).budget);
  assert.ok(bad({ schedule: { lateDays: -1, warningDays: 7 } }).schedule);
  assert.ok(bad({ progress: { gapPoints: 150 } }).progress);
  assert.deepEqual(bad({ budget: { warningPercent: 80, criticalPercent: 110 } }), {});
});

test('diffConfig : ajouts, suppressions et modifications par section', () => {
  const before = { holidays: [{ id: 'a', date: '2026-05-01' }], valueLists: [] };
  const after = {
    holidays: [
      { id: 'a', date: '2026-05-08' },
      { id: 'b', date: '2026-07-14' },
    ],
    valueLists: [],
  };
  const diff = diffConfig(before, after);
  assert.deepEqual(
    diff.map((d) => [d.section, d.added, d.removed, d.changed]),
    [['holidays', 1, 0, 1]],
  );
  assert.deepEqual(diffConfig(before, before), []);
});

test('checkConfig : intégrité référentielle (liste de valeurs utilisée par un champ)', () => {
  const config = {
    valueLists: [{ id: 'lst_1', name: 'Domaines', values: [{ code: 'rh', label: 'RH' }] }],
    customFields: [{ id: 'cfd_1', key: 'domaine', type: 'list', entity: 'project', listId: 'lst_1' }],
  };
  assert.deepEqual(checkConfig(config), []);
  const broken = { ...config, valueLists: [] };
  assert.match(checkConfig(broken)[0], /liste de valeurs/i);
});

test('export de configuration : version, empreinte, uniquement la configuration (jamais de données métier ni de comptes)', async () => {
  const sections = {
    orgSettings: [{ id: 'org', ...DEFAULT_ORG }],
    holidays: [{ id: 'h', date: '2026-05-01', label: 'Mai' }],
    customFields: [],
  };
  const bundle = await buildBundle(sections, { exportedAt: '2026-03-09T10:00:00.000Z' });
  assert.deepEqual([bundle.format, bundle.version], ['projetflow-config', 1]);
  assert.match(bundle.contentHash, /^sha256:/);
  assert.ok(!('users' in bundle.sections) && !('audit' in bundle.sections));
  const parsed = await parseBundle(JSON.stringify(bundle));
  assert.deepEqual(parsed.sections.holidays, sections.holidays);
});

test('import : fichier corrompu, falsifié, d’un autre format ou plus récent refusé', async () => {
  const bundle = await buildBundle({ holidays: [] }, { exportedAt: '2026-03-09T10:00:00.000Z' });
  await assert.rejects(parseBundle('pas du json'), (e) => e.code === 'E_VALIDATION');
  await assert.rejects(parseBundle(JSON.stringify({ ...bundle, format: 'autre' })), (e) => e.code === 'E_VALIDATION');
  await assert.rejects(parseBundle(JSON.stringify({ ...bundle, version: 9 })), (e) => /plus récent/i.test(e.userMessage));
  const tampered = { ...bundle, sections: { holidays: [{ id: 'x', date: '2026-01-01', label: 'Piège' }] } };
  await assert.rejects(parseBundle(JSON.stringify(tampered)), (e) => /empreinte/i.test(e.userMessage));
  await assert.rejects(
    parseBundle(JSON.stringify({ ...bundle, sections: { users: [] }, contentHash: bundle.contentHash })),
    (e) => e.code === 'E_VALIDATION',
  );
});
