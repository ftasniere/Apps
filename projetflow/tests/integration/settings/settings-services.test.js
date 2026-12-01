import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsEnv, rejects } from '../../helpers/settings-env.js';
import { DEFAULT_ORG } from '../../../src/modules/settings/config.js';

const org = (patch = {}) => ({ ...DEFAULT_ORG, colors: { ...DEFAULT_ORG.colors }, weekdays: [...DEFAULT_ORG.weekdays], ...patch });

test('paramètres généraux : enregistrés dans settings.json, journalisés avec l’avant/après, recopiés dans audit.json', async () => {
  const env = await settingsEnv();
  await env.admin_.settings.saveOrg(org({ name: 'Acme Conseil', currency: 'CHF' }));
  const [record] = env.disk('settings.json').orgSettings;
  assert.deepEqual([record.name, record.currency], ['Acme Conseil', 'CHF']);
  assert.equal(env.disk('settings.json').schemaVersion, 2);
  const entry = env.sharedAudit().find((e) => e.action === 'settings.org.update');
  assert.deepEqual([entry.newValue.name, entry.oldValue.name], ['Acme Conseil', DEFAULT_ORG.name]);
  assert.ok(entry.actorId);
});

test('valeurs invalides : refusées, rien d’écrit, rien de journalisé', async () => {
  const env = await settingsEnv();
  await assert.rejects(env.admin_.settings.saveOrg(org({ currency: 'euro', name: '' })), rejects('E_VALIDATION'));
  assert.equal(env.disk('settings.json').orgSettings.length, 0);
  assert.ok(!env.sharedAudit().some((e) => e.action.startsWith('settings.')));
});

test('prévisualisation : calcule les écarts sans rien écrire ni journaliser', async () => {
  const env = await settingsEnv();
  const { preview, status } = await env.admin_.settings.saveOrg(org({ name: 'Aperçu' }), { dryRun: true });
  assert.equal(status, 'preview');
  assert.deepEqual(
    preview.changes.map((c) => [c.path, c.after]),
    [['name', 'Aperçu']],
  );
  assert.equal(env.disk('settings.json').orgSettings.length, 0);
  assert.ok(!env.sharedAudit().some((e) => e.action === 'settings.org.update'));
});

test('permissions : lecture pour tous, écriture réservée à l’Administrateur', async () => {
  const env = await settingsEnv();
  await env.admin_.settings.saveOrg(org({ name: 'Visible de tous' }));
  assert.equal((await env.usr.settings.getOrg()).name, 'Visible de tous');
  for (const who of [env.mgr, env.usr]) {
    await assert.rejects(who.settings.saveOrg(org({ name: 'Piratage' })), rejects('E_FORBIDDEN'));
    await assert.rejects(who.settings.setModule('planning', false), rejects('E_FORBIDDEN'));
    await assert.rejects(who.settings.saveThresholds({ budget: { warningPercent: 50, criticalPercent: 60 } }), rejects('E_FORBIDDEN'));
    await assert.rejects(who.settings.exportConfig(), rejects('E_FORBIDDEN'));
    await assert.rejects(who.settings.reset({ sections: ['orgSettings'], confirmation: 'RÉINITIALISER' }), rejects('E_FORBIDDEN'));
  }
  assert.equal((await env.admin_.settings.getOrg()).name, 'Visible de tous');
});

test('modules : activation et désactivation, noyau protégé, journalisé', async () => {
  const env = await settingsEnv();
  assert.deepEqual(await env.usr.settings.getModules(), {
    projects: true,
    planning: true,
    governance: true,
    documents: true,
    communication: true,
    weather: true,
    methodology: true,
    settings: true,
  });
  await env.admin_.settings.setModule('governance', false);
  assert.equal(await env.usr.settings.isEnabled('governance'), false);
  assert.equal(await env.usr.settings.isEnabled('planning'), true);
  await assert.rejects(env.admin_.settings.setModule('projects', false), rejects('E_VALIDATION'));
  await assert.rejects(env.admin_.settings.setModule('inconnu', false), rejects('E_VALIDATION'));
  await env.admin_.settings.setModule('governance', true);
  assert.equal(await env.usr.settings.isEnabled('governance'), true);
  const toggles = env.sharedAudit().filter((e) => e.action === 'settings.module.toggle');
  assert.deepEqual(
    toggles.map((e) => [e.objectId, e.newValue.enabled]),
    [
      ['governance', false],
      ['governance', true],
    ],
  );
});

test('seuils d’alerte : modification persistée et journalisée ; valeurs incohérentes refusées', async () => {
  const env = await settingsEnv();
  const next = {
    budget: { warningPercent: 80, criticalPercent: 110 },
    schedule: { lateDays: 2, warningDays: 5 },
    progress: { gapPoints: 20 },
  };
  await env.admin_.settings.saveThresholds(next);
  assert.deepEqual(await env.usr.settings.getThresholds(), next);
  await assert.rejects(
    env.admin_.settings.saveThresholds({ ...next, budget: { warningPercent: 120, criticalPercent: 100 } }),
    rejects('E_VALIDATION'),
  );
  const entry = env.sharedAudit().find((e) => e.action === 'settings.threshold.update');
  assert.equal(entry.newValue.budget.criticalPercent, 110);
});

test('versions : chaque modification conserve l’état précédent ; restauration de la version précédente (aperçu puis application)', async () => {
  const env = await settingsEnv();
  await env.admin_.settings.saveOrg(org({ name: 'Version A' }));
  await env.admin_.settings.saveOrg(org({ name: 'Version B' }));
  const versions = await env.admin_.settings.listVersions();
  assert.equal(versions.length, 2, 'un instantané avant chaque modification');
  const { preview } = await env.admin_.settings.restorePrevious({ dryRun: true });
  assert.ok(preview.sections.some((s) => s.section === 'orgSettings'));
  assert.equal((await env.admin_.settings.getOrg()).name, 'Version B', 'l’aperçu n’écrit rien');
  await env.admin_.settings.restorePrevious();
  assert.equal((await env.admin_.settings.getOrg()).name, 'Version A');
  assert.ok(env.sharedAudit().some((e) => e.action === 'settings.version.restore'));
  assert.equal((await env.admin_.settings.listVersions()).length, 3, 'la restauration est elle-même réversible');
});

test('versions : 20 instantanés au maximum, identiques non dupliqués', async () => {
  const env = await settingsEnv();
  for (let i = 0; i < 25; i += 1) await env.admin_.settings.saveOrg(org({ name: `N${i}` }));
  assert.equal((await env.admin_.settings.listVersions()).length, 20);
  const before = (await env.admin_.settings.listVersions()).length;
  await env.admin_.settings.saveOrg(org({ name: 'N24' }));
  assert.equal((await env.admin_.settings.listVersions()).length, before, 'aucune modification : aucun instantané');
});

test('versions : restauration seule à l’Administrateur ; la restauration n’efface pas le logo courant', async () => {
  const env = await settingsEnv();
  const logo = `data:image/png;base64,${'A'.repeat(100)}`;
  await env.admin_.settings.saveOrg(org({ name: 'Avant' }));
  await env.admin_.settings.saveOrg(org({ name: 'Après', logo }));
  await assert.rejects(env.mgr.settings.restorePrevious(), rejects('E_FORBIDDEN'));
  await env.admin_.settings.restorePrevious();
  const restored = await env.admin_.settings.getOrg();
  assert.deepEqual([restored.name, restored.logo], ['Avant', logo]);
});

test('export puis import dans un autre dossier : même configuration, prévisualisation, journalisation', async () => {
  const source = await settingsEnv();
  await source.admin_.settings.saveOrg(org({ name: 'Source SA', weekdays: [1, 2, 3, 4] }));
  await source.admin_.settings.setModule('governance', false);
  const { text, filename } = await source.admin_.settings.exportConfig();
  assert.match(filename, /^configuration-projetflow-\d{4}-\d{2}-\d{2}\.json$/);
  const parsed = JSON.parse(text);
  assert.ok(!JSON.stringify(parsed).includes('usr_'), 'aucune donnée de compte ni de personne');
  assert.ok(source.sharedAudit().some((e) => e.action === 'settings.export'));

  const target = await settingsEnv();
  const { preview } = await target.admin_.settings.importConfig(text, { dryRun: true });
  assert.ok(preview.sections.some((s) => s.section === 'orgSettings'));
  assert.equal((await target.admin_.settings.getOrg()).name, DEFAULT_ORG.name);
  await target.admin_.settings.importConfig(text);
  assert.deepEqual([(await target.usr.settings.getOrg()).name, (await target.usr.settings.getOrg()).weekdays], ['Source SA', [1, 2, 3, 4]]);
  assert.equal(await target.usr.settings.isEnabled('governance'), false);
  assert.ok(target.sharedAudit().some((e) => e.action === 'settings.import'));
  assert.equal((await target.admin_.settings.listVersions()).length, 1, 'l’état d’avant import est conservé');
});

test('import : fichier falsifié ou invalide refusé sans rien changer ; Gestionnaire refusé', async () => {
  const env = await settingsEnv();
  await env.admin_.settings.saveOrg(org({ name: 'Intacte' }));
  const { text } = await env.admin_.settings.exportConfig();
  const forged = JSON.parse(text);
  forged.sections.orgSettings[0].name = 'Piège';
  await assert.rejects(env.admin_.settings.importConfig(JSON.stringify(forged)), rejects('E_VALIDATION'));
  await assert.rejects(env.admin_.settings.importConfig('{pas du json'), rejects('E_VALIDATION'));
  await assert.rejects(env.mgr.settings.importConfig(text), rejects('E_FORBIDDEN'));
  assert.equal((await env.admin_.settings.getOrg()).name, 'Intacte');
});

test('réinitialisation contrôlée : confirmation exacte, aperçu, instantané préalable, restaurable', async () => {
  const env = await settingsEnv();
  await env.admin_.settings.saveOrg(org({ name: 'À conserver' }));
  await env.admin_.settings.saveThresholds({
    budget: { warningPercent: 50, criticalPercent: 60 },
    schedule: { lateDays: 0, warningDays: 7 },
    progress: { gapPoints: 15 },
  });
  await assert.rejects(env.admin_.settings.reset({ sections: ['orgSettings'], confirmation: 'oui' }), rejects('E_VALIDATION'));
  await assert.rejects(env.admin_.settings.reset({ sections: ['users'], confirmation: 'RÉINITIALISER' }), rejects('E_VALIDATION'));
  const { preview } = await env.admin_.settings.reset({ sections: ['orgSettings'], confirmation: 'RÉINITIALISER' }, { dryRun: true });
  assert.ok(preview.sections.length);
  assert.equal((await env.admin_.settings.getOrg()).name, 'À conserver');
  await env.admin_.settings.reset({ sections: ['orgSettings'], confirmation: 'RÉINITIALISER' });
  assert.equal((await env.admin_.settings.getOrg()).name, DEFAULT_ORG.name);
  assert.equal((await env.admin_.settings.getThresholds()).budget.criticalPercent, 60, 'seule la section choisie est réinitialisée');
  assert.ok(env.sharedAudit().some((e) => e.action === 'settings.reset'));
  await env.admin_.settings.restorePrevious();
  assert.equal((await env.admin_.settings.getOrg()).name, 'À conserver');
});

test('un fichier settings.json encore en version 1 est lu, migré, puis réécrit en version 2 à la première modification', async () => {
  const env = await settingsEnv();
  const file = env.disk('settings.json');
  const v1 = { ...file, schemaVersion: 1 };
  for (const k of [
    'orgSettings',
    'modules',
    'thresholds',
    'valueLists',
    'lifecycles',
    'notificationRules',
    'settingsVersions',
    'approvals',
    'notifications',
  ])
    delete v1[k];
  env.mockFs.setFile(env.root, 'settings.json', JSON.stringify(v1));
  await env.engine.refresh();
  assert.equal((await env.usr.settings.getOrg()).name, DEFAULT_ORG.name, 'lisible sans écriture');
  assert.equal(env.disk('settings.json').schemaVersion, 1, 'lecture seule : fichier inchangé');
  await env.admin_.settings.saveOrg(org({ name: 'Migré' }));
  assert.equal(env.disk('settings.json').schemaVersion, 2);
  assert.equal(env.disk('settings.json').orgSettings[0].name, 'Migré');
});
