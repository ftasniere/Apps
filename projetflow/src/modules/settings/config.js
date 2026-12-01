/**
 * Configuration de l'application : valeurs par défaut, validation, comparaison, intégrité référentielle,
 * export / import. Fonctions PURES (aucun accès aux données) : les services les orchestrent.
 */
import { AppError } from '../../core/errors.js';
import { parseJson } from '../../core/safe-json.js';
import { canonicalize, sha256Hex } from '../../data/envelope.js';

export const MODULES = Object.freeze(
  [
    { code: 'projects', label: 'Projets', core: true },
    { code: 'planning', label: 'Planning (Gantt, Kanban, PERT, calendrier)', core: false },
    { code: 'governance', label: 'Gouvernance (risques, décisions, changements, comités, alertes)', core: false },
    { code: 'documents', label: 'Documentation projet (bibliothèque, revues, modèles)', core: false },
    { code: 'communication', label: 'Communication projet (plan, parties prenantes, communications, réunions)', core: false },
    { code: 'weather', label: 'Météo projet et présentations PowerPoint', core: false },
    { code: 'methodology', label: 'Boîte à outils méthodologique (fiches méthode, recommandations)', core: false },
    { code: 'settings', label: 'Paramétrage', core: true },
  ].map((m) => Object.freeze(m)),
);

export const LANGUAGES = Object.freeze([{ code: 'fr', label: 'Français' }]);
export const DATE_FORMATS = Object.freeze(['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY']);
export const WEEKDAY_LABELS = Object.freeze(['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']);

export const DEFAULT_ORG = Object.freeze({
  name: 'Mon organisation',
  colors: Object.freeze({ primary: '#1f5fbf', accent: '#17693a' }),
  language: 'fr',
  timezone: 'Europe/Paris',
  currency: 'EUR',
  dateFormat: 'DD/MM/YYYY',
  weekdays: Object.freeze([1, 2, 3, 4, 5]),
  /** Droits limités du Gestionnaire, ouverts par l'Administrateur (fermés par défaut). */
  managerRights: Object.freeze({ templates: false, valueLists: false }),
});

export const DEFAULT_THRESHOLDS = Object.freeze({
  budget: Object.freeze({ warningPercent: 90, criticalPercent: 100 }),
  schedule: Object.freeze({ lateDays: 0, warningDays: 7 }),
  progress: Object.freeze({ gapPoints: 15 }),
});

export const ORG_ID = 'org';
export const THRESHOLDS_ID = 'thresholds';
export const MODULES_ID = 'modules';

/** Sections de configuration (versionnées, exportables). Les versions, approbations et notifications n'en font pas partie. */
export const CONFIG_SECTIONS = Object.freeze([
  'orgSettings',
  'modules',
  'thresholds',
  'valueLists',
  'lifecycles',
  'notificationRules',
  'customFields',
  'projectTemplates',
  'workflows',
  'holidays',
  'governance',
]);

const HEX = /^#[0-9a-f]{6}$/i;
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
/** Rapport de contraste WCAG entre deux couleurs #rrggbb. */
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const MAX_LOGO_BYTES = 256 * 1024;

export function validateLogo(dataUri) {
  const match = /^data:(image\/(?:png|jpeg|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(dataUri ?? '');
  if (!match) return { logo: 'Le logo doit être une image PNG, JPEG ou SVG intégrée (pas de lien externe).' };
  const bytes = Math.floor((match[2].length * 3) / 4);
  if (bytes > MAX_LOGO_BYTES) return { logo: 'Le logo ne doit pas dépasser 256 Ko.' };
  if (match[1] === 'image/svg+xml') {
    let svg;
    try {
      svg = atob(match[2]);
    } catch {
      return { logo: 'Image SVG illisible.' };
    }
    const active = /<\s*(script|foreignObject|iframe|object|embed)\b|\bon[a-z]+\s*=|<!ENTITY|javascript:/i.test(svg);
    const external = [...svg.matchAll(/\b(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)].some((m) => !m[1].startsWith('#'));
    if (active || external) return { logo: 'Ce SVG contient du contenu actif ou une référence externe : refusé.' };
  }
  return {};
}

export function validateOrg(org) {
  const errors = {};
  const name = String(org.name ?? '').trim();
  if (!name || name.length > 80) errors.name = 'Le nom de l’organisation est obligatoire (80 caractères maximum).';
  for (const key of ['primary', 'accent']) {
    const color = org.colors?.[key];
    if (!HEX.test(color ?? '')) errors[`colors.${key}`] = 'Couleur invalide : format attendu #rrggbb.';
    else if (key === 'primary' && contrastRatio(color, '#ffffff') < 4.5)
      errors[`colors.${key}`] = 'Contraste insuffisant avec le texte blanc (minimum 4,5 : 1) : choisissez une couleur plus foncée.';
  }
  if (!LANGUAGES.some((l) => l.code === org.language)) errors.language = 'Langue non disponible.';
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: org.timezone });
  } catch {
    errors.timezone = 'Fuseau horaire inconnu (exemple : Europe/Paris).';
  }
  try {
    if (!/^[A-Z]{3}$/.test(org.currency ?? '')) throw new Error('format');
    new Intl.NumberFormat('fr-FR', { style: 'currency', currency: org.currency });
  } catch {
    errors.currency = 'Devise invalide (code ISO à 3 lettres, exemple : EUR).';
  }
  if (!DATE_FORMATS.includes(org.dateFormat)) errors.dateFormat = 'Format de date non reconnu.';
  const days = org.weekdays;
  if (
    !Array.isArray(days) ||
    !days.length ||
    days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
    new Set(days).size !== days.length
  )
    errors.weekdays = 'Choisissez au moins un jour ouvré (sans doublon).';
  if (org.logo !== undefined) Object.assign(errors, validateLogo(org.logo));
  return errors;
}

export function validateModules(states = {}) {
  const errors = {};
  for (const [code, enabled] of Object.entries(states)) {
    const module = MODULES.find((m) => m.code === code);
    if (!module) errors[code] = 'Module inconnu.';
    else if (module.core && enabled === false)
      errors[code] = `Le module « ${module.label} » fait partie du noyau : il ne peut pas être désactivé.`;
  }
  return errors;
}

export function isModuleEnabled(states = {}, code) {
  const module = MODULES.find((m) => m.code === code);
  if (!module) return false;
  return module.core ? true : states[code] !== false;
}

const int = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

export function validateThresholds(t) {
  const errors = {};
  const { warningPercent: w, criticalPercent: c } = t.budget ?? {};
  if (!int(w, 1, 500) || !int(c, 1, 500) || w > c)
    errors.budget = 'Budget : seuils entiers de 1 à 500 %, l’avertissement ne dépassant pas le seuil critique.';
  if (!int(t.schedule?.lateDays, 0, 365) || !int(t.schedule?.warningDays, 0, 365))
    errors.schedule = 'Planning : délais en jours entiers (0 à 365).';
  if (!int(t.progress?.gapPoints, 1, 100)) errors.progress = 'Avancement : écart toléré de 1 à 100 points.';
  return errors;
}

/** Valeurs en vigueur (réglage enregistré complété par les valeurs par défaut). */
export const resolveThresholds = (stored) => ({
  budget: { ...DEFAULT_THRESHOLDS.budget, ...stored?.budget },
  schedule: { ...DEFAULT_THRESHOLDS.schedule, ...stored?.schedule },
  progress: { ...DEFAULT_THRESHOLDS.progress, ...stored?.progress },
});
/** Fusion SANS revalidation : sert à valider une saisie (l'erreur doit être vue, pas masquée par une valeur par défaut). */
export const mergeOrg = (stored) => ({
  ...DEFAULT_ORG,
  ...stored,
  colors: { ...DEFAULT_ORG.colors, ...stored?.colors },
  managerRights: { ...DEFAULT_ORG.managerRights, ...stored?.managerRights },
});

/**
 * Valeurs en vigueur de l'organisation, pour la LECTURE, et liste des valeurs IGNORÉES. Le fichier est modifiable hors application :
 * l'identité visuelle et les droits sont REVALIDÉS (couleur #rrggbb lisible, logo image intégrée sans contenu actif, droits
 * booléens) ; une valeur invalide est remplacée par la valeur par défaut ET signalée (`issues`), jamais en silence.
 */
export function inspectOrg(stored) {
  const org = mergeOrg(stored);
  const issues = [];
  if (!HEX.test(org.colors.primary) || contrastRatio(org.colors.primary, '#ffffff') < 4.5) {
    org.colors.primary = DEFAULT_ORG.colors.primary;
    issues.push('couleur principale');
  }
  if (!HEX.test(org.colors.accent)) {
    org.colors.accent = DEFAULT_ORG.colors.accent;
    issues.push('couleur d’accent');
  }
  if (org.logo !== undefined && Object.keys(validateLogo(org.logo)).length) {
    delete org.logo;
    issues.push('logo');
  }
  for (const key of Object.keys(org.managerRights)) {
    if (typeof org.managerRights[key] !== 'boolean') {
      org.managerRights[key] = DEFAULT_ORG.managerRights[key] ?? false;
      issues.push(`droit « ${key} »`);
    }
  }
  return { org, issues };
}
export const resolveOrg = (stored) => inspectOrg(stored).org;

/** Écarts par section (éléments identifiés par `id`) : seules les sections modifiées sont retournées. */
export function diffConfig(before, after) {
  const out = [];
  for (const section of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = new Map((before[section] ?? []).map((e) => [e.id, canonicalize(e)]));
    const b = new Map((after[section] ?? []).map((e) => [e.id, canonicalize(e)]));
    const added = [...b.keys()].filter((id) => !a.has(id)).length;
    const removed = [...a.keys()].filter((id) => !b.has(id)).length;
    const changed = [...b.keys()].filter((id) => a.has(id) && a.get(id) !== b.get(id)).length;
    if (added || removed || changed) out.push({ section, added, removed, changed });
  }
  return out;
}

/** Contrôle d'intégrité d'une configuration complète ; retourne la liste des problèmes (vide si cohérente). */
export function checkConfig(config) {
  const problems = [];
  const lists = new Set((config.valueLists ?? []).map((l) => l.id));
  for (const field of (config.customFields ?? []).filter((f) => f.active !== false))
    if (field.listId && !lists.has(field.listId))
      problems.push(`Le champ « ${field.key} » utilise une liste de valeurs inexistante (${field.listId}).`);
  return problems;
}

const bundleError = (message) => new AppError('E_VALIDATION', message);
export const BUNDLE_FORMAT = 'projetflow-config';
export const BUNDLE_VERSION = 1;

const bundleHash = async (b) =>
  `sha256:${await sha256Hex(canonicalize({ format: b.format, version: b.version, exportedAt: b.exportedAt, sections: b.sections }))}`;

/** Export : uniquement la configuration (aucune donnée métier, aucun compte, aucun journal). */
export async function buildBundle(sections, { exportedAt = new Date().toISOString() } = {}) {
  const picked = Object.fromEntries(Object.entries(sections).filter(([name]) => CONFIG_SECTIONS.includes(name)));
  const bundle = { format: BUNDLE_FORMAT, version: BUNDLE_VERSION, exportedAt, sections: picked };
  return { ...bundle, contentHash: await bundleHash(bundle) };
}

export async function parseBundle(text) {
  let bundle;
  try {
    bundle = parseJson(text);
  } catch {
    throw bundleError('Fichier de configuration illisible (JSON invalide).');
  }
  if (!bundle || bundle.format !== BUNDLE_FORMAT || typeof bundle.sections !== 'object' || Array.isArray(bundle.sections))
    throw bundleError('Ce fichier n’est pas une configuration ProjetFlow.');
  if (bundle.version > BUNDLE_VERSION) throw bundleError('Cette configuration a été exportée par une version plus récente de ProjetFlow.');
  if (bundle.contentHash !== (await bundleHash(bundle)))
    throw bundleError('L’empreinte de la configuration est incorrecte : le fichier a été modifié ou est corrompu.');
  const unknown = Object.keys(bundle.sections).filter((s) => !CONFIG_SECTIONS.includes(s));
  if (unknown.length) throw bundleError(`Sections non autorisées dans une configuration : ${unknown.join(', ')}.`);
  if (Object.values(bundle.sections).some((v) => !Array.isArray(v))) throw bundleError('Chaque section doit être une liste.');
  return bundle;
}
