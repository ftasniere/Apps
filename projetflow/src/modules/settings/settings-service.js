/**
 * Paramétrage général (Administrateur) : organisation, modules, seuils d'alerte, versions et restauration,
 * export / import, réinitialisation contrôlée.
 *
 * Toute modification : droit → validation → (aperçu `dryRun`) → UNE écriture qui conserve d'abord l'état précédent
 * (version restaurable) → journal d'audit avec l'avant/après. Les champs personnalisés ne sont jamais supprimés.
 */
import { AppError } from '../../core/errors.js';
import { diffObjects } from '../../core/diff.js';
import {
  CONFIG_SECTIONS,
  MODULES,
  MODULES_ID,
  ORG_ID,
  THRESHOLDS_ID,
  buildBundle,
  checkConfig,
  diffConfig,
  isModuleEnabled,
  parseBundle,
  inspectOrg,
  mergeOrg,
  resolveOrg,
  resolveThresholds,
  validateModules,
  validateOrg,
  validateThresholds,
} from './config.js';
import { captureInto, configOf, restoredConfig } from './config-versions.js';

export const RESET_CONFIRMATION = 'RÉINITIALISER';
export const RESETTABLE = Object.freeze([
  'orgSettings',
  'modules',
  'thresholds',
  'valueLists',
  'lifecycles',
  'notificationRules',
  'projectTemplates',
  'customFields',
]);

const invalid = (errors, prefix = '') =>
  new AppError('E_VALIDATION', `${prefix}${Object.values(errors).join(' ')}`.trim(), { details: { errors } });
const today = (now) => new Date(now()).toISOString().slice(0, 10);

/** Fait apparaître le logo comme « modifié » dans le journal sans le copier (volumineux). */
const scrubLogo = (o) => (o && 'logo' in o ? { ...o, logo: o.logo ? '[image]' : undefined } : o);
const changesOf = (before, after) => {
  const { oldValue, newValue } = diffObjects(scrubLogo(before), scrubLogo(after));
  return {
    oldValue,
    newValue,
    list: Object.keys({ ...oldValue, ...newValue }).map((path) => ({ path, before: oldValue[path], after: newValue[path] })),
  };
};

export function createSettingsService({ repo, auth, audit, now = Date.now }) {
  const actorId = () => auth.state().user?.id ?? null;
  const admin = () => auth.assertCan('settings.global.update');
  const read = async () => configOf(await repo.snapshot());

  /**
   * Cœur commun : `build(config)` retourne la configuration cible ; aperçu si `dryRun`, sinon écriture unique
   * (instantané préalable + sections modifiées) puis journalisation par `record(preview)`.
   */
  async function commit({ label, build, record, dryRun = false }) {
    admin();
    const current = await read();
    const next = build(structuredClone(current));
    const problems = checkConfig(next);
    if (problems.length) throw invalid({ integrity: problems.join(' ') });
    const sections = diffConfig(current, next);
    const preview = { sections, changes: [] };
    if (!sections.length) return { status: 'unchanged', preview };
    if (dryRun) return { status: 'preview', preview };
    await repo.transact((draft, { stamp, actor }) => {
      captureInto(draft, { label, stamp, actor, now: now() });
      for (const { section } of sections) draft[section] = next[section];
    });
    await record?.(preview, { current, next });
    return { status: 'applied', preview };
  }

  const storedOrg = (config) => config.orgSettings.find((o) => o.id === ORG_ID);
  const orgOf = (config) => resolveOrg(storedOrg(config));
  let reportedIssues = '';
  /** Lecture de l'identité de l'organisation : valeurs invalides ignorées (défauts) ET signalées ; journal local, une fois par état. */
  async function inspectedOrg() {
    const result = inspectOrg(storedOrg(await read()));
    const signature = result.issues.join('|');
    if (signature && signature !== reportedIssues)
      log('config.org.ignored', 'settings', ORG_ID, { reason: `Valeurs ignorées : ${result.issues.join(', ')}` }).catch(() => {});
    reportedIssues = signature;
    return result;
  }
  const thresholdsOf = (config) => resolveThresholds(config.thresholds.find((t) => t.id === THRESHOLDS_ID));
  const statesOf = (config) => config.modules.find((m) => m.id === MODULES_ID)?.states ?? {};
  const log = (action, objectType, objectId, extra = {}) => audit.record({ action, actorId: actorId(), objectType, objectId, ...extra });

  const api = {
    async getOrg() {
      return (await inspectedOrg()).org;
    },

    /** Valeurs invalides du fichier, ignorées à la lecture (liste vide si tout va bien). */
    async getOrgIssues() {
      return (await inspectedOrg()).issues;
    },

    async saveOrg(input, { dryRun = false } = {}) {
      let diff;
      const result = await commit({
        label: 'Paramètres généraux',
        dryRun,
        build(config) {
          const before = orgOf(config);
          const after = mergeOrg({ ...before, ...input, logo: input.logo === undefined ? before.logo : (input.logo ?? undefined) });
          if (!after.logo) delete after.logo;
          const errors = validateOrg(after);
          if (Object.keys(errors).length) throw invalid(errors);
          diff = changesOf(before, after);
          config.orgSettings = [{ id: ORG_ID, ...after }];
          return config;
        },
        record: () => log('settings.org.update', 'settings', ORG_ID, { oldValue: diff.oldValue, newValue: diff.newValue }),
      });
      result.preview.changes = diff?.list ?? [];
      return result;
    },

    async getModules() {
      const states = statesOf(await read());
      return Object.fromEntries(MODULES.map((m) => [m.code, isModuleEnabled(states, m.code)]));
    },
    async isEnabled(code) {
      return isModuleEnabled(statesOf(await read()), code);
    },

    async setModule(code, enabled, { dryRun = false } = {}) {
      let before;
      const result = await commit({
        label: `Module « ${code} »`,
        dryRun,
        build(config) {
          const states = { ...statesOf(config), [code]: Boolean(enabled) };
          const errors = validateModules(states);
          if (Object.keys(errors).length) throw invalid(errors);
          before = isModuleEnabled(statesOf(config), code);
          config.modules = [{ id: MODULES_ID, states }];
          return config;
        },
        record: () =>
          log('settings.module.toggle', 'module', code, { oldValue: { enabled: before }, newValue: { enabled: Boolean(enabled) } }),
      });
      result.preview.changes = [{ path: code, before, after: Boolean(enabled) }];
      return result;
    },

    async getThresholds() {
      return thresholdsOf(await read());
    },

    async saveThresholds(input, { dryRun = false } = {}) {
      let diff;
      const result = await commit({
        label: 'Seuils d’alerte',
        dryRun,
        build(config) {
          const before = thresholdsOf(config);
          const after = resolveThresholds({ ...before, ...input });
          const errors = validateThresholds(after);
          if (Object.keys(errors).length) throw invalid(errors);
          diff = changesOf(before, after);
          config.thresholds = [{ id: THRESHOLDS_ID, ...after }];
          return config;
        },
        record: () => log('settings.threshold.update', 'settings', THRESHOLDS_ID, { oldValue: diff.oldValue, newValue: diff.newValue }),
      });
      result.preview.changes = diff?.list ?? [];
      return result;
    },

    async listVersions() {
      const { settingsVersions } = await repo.snapshot();
      return settingsVersions.map(({ id, at, by, label }) => ({ id, at, by, label })).reverse();
    },

    async restore(versionId, { dryRun = false } = {}) {
      admin();
      const { settingsVersions } = await repo.snapshot();
      const version = settingsVersions.find((v) => v.id === versionId);
      if (!version) throw new AppError('E_NOT_FOUND', 'Version de configuration introuvable.');
      return commit({
        label: `Avant restauration de la version du ${version.at.slice(0, 10)}`,
        dryRun,
        build: (config) => restoredConfig(version, config),
        record: () => log('settings.version.restore', 'settings', versionId, { newValue: { label: version.label, at: version.at } }),
      });
    },

    async restorePrevious(options = {}) {
      admin();
      const { settingsVersions } = await repo.snapshot();
      const last = settingsVersions.at(-1);
      if (!last) throw new AppError('E_NOT_FOUND', 'Aucune version précédente à restaurer.');
      return api.restore(last.id, options);
    },

    async exportConfig() {
      admin();
      const config = await read();
      const bundle = await buildBundle(config, { exportedAt: new Date(now()).toISOString() });
      await log('settings.export', 'settings', 'configuration', { newValue: { sections: Object.keys(bundle.sections) } });
      return {
        filename: `configuration-projetflow-${today(now)}.json`,
        mime: 'application/json;charset=utf-8',
        text: `${JSON.stringify(bundle, null, 2)}\n`,
        bundle,
      };
    },

    async importConfig(text, { dryRun = false } = {}) {
      admin();
      const bundle = await parseBundle(text);
      const sections = bundle.sections;
      const errors = {};
      const org = sections.orgSettings?.[0];
      if (org)
        Object.assign(errors, Object.fromEntries(Object.entries(validateOrg(mergeOrg(org))).map(([k, v]) => [`orgSettings.${k}`, v])));
      if (sections.modules?.[0]) Object.assign(errors, validateModules(sections.modules[0].states));
      if (sections.thresholds?.[0]) Object.assign(errors, validateThresholds(resolveThresholds(sections.thresholds[0])));
      for (const [name, items] of Object.entries(sections))
        if (items.some((i) => !i || typeof i !== 'object' || typeof i.id !== 'string'))
          errors[name] = `Section « ${name} » : chaque élément doit avoir un identifiant.`;
      if (Object.keys(errors).length) throw invalid(errors, 'Configuration refusée : ');
      return commit({
        label: 'Avant import de configuration',
        dryRun,
        build(config) {
          for (const [name, items] of Object.entries(sections)) {
            if (name === 'customFields') {
              // Les champs ne sont jamais supprimés : ceux de l'import s'ajoutent ou se mettent à jour par clé.
              const byKey = new Map(config.customFields.map((f) => [`${f.entity}/${f.key}`, f]));
              for (const f of items) {
                const existing = byKey.get(`${f.entity}/${f.key}`);
                byKey.set(`${f.entity}/${f.key}`, existing ? { ...f, id: existing.id } : f);
              }
              config.customFields = [...byKey.values()];
            } else config[name] = items;
          }
          return config;
        },
        record: (preview) =>
          log('settings.import', 'settings', 'configuration', { newValue: { sections: preview.sections.map((s) => s.section) } }),
      });
    },

    async reset({ sections, confirmation }, { dryRun = false } = {}) {
      admin();
      const list = [...new Set(sections ?? [])];
      if (!list.length || list.some((s) => !RESETTABLE.includes(s)))
        throw invalid({ sections: `Sections réinitialisables : ${RESETTABLE.join(', ')}.` });
      if (!dryRun && confirmation !== RESET_CONFIRMATION)
        throw invalid({ confirmation: `Saisissez exactement « ${RESET_CONFIRMATION} » pour confirmer.` });
      return commit({
        label: 'Avant réinitialisation',
        dryRun,
        build(config) {
          for (const name of list) {
            // Les champs personnalisés sont archivés, jamais supprimés : les valeurs déjà saisies restent lisibles.
            config[name] = name === 'customFields' ? config.customFields.map((f) => ({ ...f, active: false })) : [];
          }
          return config;
        },
        record: () => log('settings.reset', 'settings', 'configuration', { newValue: { sections: list } }),
      });
    },
  };
  return api;
}

export { CONFIG_SECTIONS };
