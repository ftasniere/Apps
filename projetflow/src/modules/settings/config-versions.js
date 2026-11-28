/**
 * Versions de configuration : instantané de l'état AVANT chaque modification (20 au maximum, identiques non dupliqués).
 * Le logo n'est pas versionné (volumineux) : une restauration conserve le logo courant.
 */
import { newId } from '../../core/ids.js';
import { canonicalize } from '../../data/envelope.js';
import { CONFIG_SECTIONS, ORG_ID } from './config.js';

export const MAX_VERSIONS = 20;

/** Sections de configuration d'un instantané de fichier (copie). */
export const configOf = (snapshot) => Object.fromEntries(CONFIG_SECTIONS.map((s) => [s, structuredClone(snapshot[s] ?? [])]));

const withoutLogo = (config) => ({
  ...config,
  orgSettings: config.orgSettings.map(({ logo: _logo, ...rest }) => rest),
});

/** Ajoute l'instantané dans le brouillon `draft` (dans la transaction d'écriture de la modification). */
export function captureInto(draft, { label, stamp, actor, now }) {
  const config = withoutLogo(configOf(draft));
  const last = draft.settingsVersions.at(-1);
  if (last && canonicalize(last.config) === canonicalize(config)) return;
  draft.settingsVersions.push({ id: newId('ver', { now }), at: stamp, by: actor, label, config });
  if (draft.settingsVersions.length > MAX_VERSIONS) draft.settingsVersions.splice(0, draft.settingsVersions.length - MAX_VERSIONS);
}

/** Config restaurée : sections de la version ; logo courant conservé ; champs absents de la version archivés (jamais supprimés). */
export function restoredConfig(version, current) {
  const next = structuredClone(version.config);
  const logo = current.orgSettings[0]?.logo;
  if (logo && next.orgSettings[0]) next.orgSettings[0].logo = logo;
  else if (logo) next.orgSettings = [{ id: ORG_ID, logo }];
  const kept = new Set(next.customFields.map((f) => f.id));
  const orphans = current.customFields.filter((f) => !kept.has(f.id)).map((f) => ({ ...f, active: false }));
  next.customFields = [...next.customFields, ...orphans];
  return next;
}
