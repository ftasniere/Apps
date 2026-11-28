/**
 * Cycle de vie des projets : étapes, statuts, transitions, rôles, approbations. Fonctions PURES.
 * Un cycle de vie se valide AVANT activation (départ unique, aucun statut inaccessible, aucune impasse).
 */
import { canonicalize } from '../../data/envelope.js';

export const PROJECT_STATUS_CODES = Object.freeze([
  'idea',
  'study',
  'validation',
  'launched',
  'in_progress',
  'paused',
  'at_risk',
  'closed',
  'cancelled',
  'archived',
]);
/** Rôles pouvant effectuer ou approuver une transition (le profil Utilisateur est en lecture seule). */
export const TRANSITION_ROLES = Object.freeze(['manager', 'admin']);
const CODE = new RegExp('^[a-z][a-z0-9_]{1,31}$');
const MGR = ['manager', 'admin'];

const t = (id, from, to, extra = {}) => ({ id, from, to, roles: [...MGR], ...extra });

/** Cycle de vie recommandé : les 10 statuts de projet regroupés en 6 étapes (idée → archivage). */
export function defaultLifecycle() {
  return {
    stages: [
      { code: 'idea', label: 'Idée' },
      { code: 'study', label: 'Étude' },
      { code: 'validation', label: 'Validation' },
      { code: 'realisation', label: 'Réalisation' },
      { code: 'closure', label: 'Clôture' },
      { code: 'archive', label: 'Archivage' },
    ],
    statuses: [
      { code: 'idea', label: 'Idée', stage: 'idea', initial: true },
      { code: 'study', label: 'Étude', stage: 'study' },
      { code: 'validation', label: 'Validation', stage: 'validation' },
      { code: 'launched', label: 'Lancé', stage: 'realisation' },
      { code: 'in_progress', label: 'En cours', stage: 'realisation' },
      { code: 'paused', label: 'En pause', stage: 'realisation' },
      { code: 'at_risk', label: 'En risque', stage: 'realisation' },
      { code: 'closed', label: 'Clôturé', stage: 'closure', final: true },
      { code: 'cancelled', label: 'Annulé', stage: 'closure', final: true },
      { code: 'archived', label: 'Archivé', stage: 'archive', final: true },
    ],
    transitions: [
      t('idea-study', 'idea', 'study'),
      t('idea-cancelled', 'idea', 'cancelled', { requireReason: true }),
      t('study-idea', 'study', 'idea'),
      t('study-validation', 'study', 'validation'),
      t('study-cancelled', 'study', 'cancelled', { requireReason: true }),
      t('validation-study', 'validation', 'study'),
      t('validation-launched', 'validation', 'launched', { approval: { roles: ['admin'] } }),
      t('validation-cancelled', 'validation', 'cancelled', { requireReason: true }),
      t('launched-in_progress', 'launched', 'in_progress'),
      t('launched-paused', 'launched', 'paused'),
      t('launched-at_risk', 'launched', 'at_risk'),
      t('launched-cancelled', 'launched', 'cancelled', { requireReason: true }),
      t('in_progress-paused', 'in_progress', 'paused'),
      t('in_progress-at_risk', 'in_progress', 'at_risk'),
      t('in_progress-closed', 'in_progress', 'closed'),
      t('in_progress-cancelled', 'in_progress', 'cancelled', { requireReason: true }),
      t('paused-in_progress', 'paused', 'in_progress'),
      t('paused-cancelled', 'paused', 'cancelled', { requireReason: true }),
      t('at_risk-in_progress', 'at_risk', 'in_progress'),
      t('at_risk-paused', 'at_risk', 'paused'),
      t('at_risk-closed', 'at_risk', 'closed'),
      t('at_risk-cancelled', 'at_risk', 'cancelled', { requireReason: true }),
      t('closed-archived', 'closed', 'archived'),
      t('cancelled-archived', 'cancelled', 'archived'),
    ],
  };
}

const rolesProblem = (roles) => !Array.isArray(roles) || !roles.length || roles.some((r) => !TRANSITION_ROLES.includes(r));

/** Liste des problèmes (vide si le cycle de vie peut être activé). */
export function validateLifecycle(lc) {
  const problems = [];
  const stages = lc.stages ?? [];
  const statuses = lc.statuses ?? [];
  const transitions = lc.transitions ?? [];
  if (!stages.length) problems.push('Au moins une étape est nécessaire.');
  stages.forEach((s) => {
    if (!CODE.test(s.code ?? '') || !String(s.label ?? '').trim())
      problems.push(`Étape invalide « ${s.code ?? ''} » : code (a-z, 0-9, _) et libellé obligatoires.`);
  });
  if (new Set(stages.map((s) => s.code)).size !== stages.length) problems.push('Étapes en double.');

  if (statuses.length < 2) problems.push('Au moins deux statuts sont nécessaires.');
  for (const s of statuses) {
    if (!CODE.test(s.code ?? '')) problems.push(`Code de statut invalide « ${s.code ?? ''} » (lettres minuscules, chiffres et souligné).`);
    if (!String(s.label ?? '').trim()) problems.push(`Libellé manquant pour le statut « ${s.code} ».`);
    if (!stages.some((st) => st.code === s.stage)) problems.push(`Étape inconnue « ${s.stage ?? ''} » pour le statut « ${s.code} ».`);
  }
  if (new Set(statuses.map((s) => s.code)).size !== statuses.length) problems.push('Statuts en double (codes répétés).');
  const initials = statuses.filter((s) => s.initial);
  if (initials.length !== 1) problems.push(`Il faut un seul statut initial (actuellement ${initials.length}).`);
  if (!statuses.some((s) => s.final)) problems.push('Il faut au moins un statut final.');

  const codes = new Set(statuses.map((s) => s.code));
  const seen = new Set();
  for (const tr of transitions) {
    const label = `${tr.from} → ${tr.to}`;
    if (!codes.has(tr.from) || !codes.has(tr.to)) problems.push(`Transition « ${label} » : statut inconnu.`);
    else if (tr.from === tr.to) problems.push(`Transition « ${label} » : un statut ne peut pas pointer vers lui-même.`);
    if (seen.has(label)) problems.push(`Transition « ${label} » en double.`);
    seen.add(label);
    if (rolesProblem(tr.roles)) problems.push(`Transition « ${label} » : choisissez au moins un rôle (Gestionnaire, Administrateur).`);
    if (tr.approval !== undefined && tr.approval !== null && rolesProblem(tr.approval.roles))
      problems.push(`Transition « ${label} » : l’approbation exige au moins un rôle valide.`);
  }

  const initial = initials[0]?.code;
  if (initial) {
    const reached = new Set([initial]);
    const queue = [initial];
    while (queue.length) {
      const from = queue.shift();
      for (const tr of transitions)
        if (tr.from === from && !reached.has(tr.to) && codes.has(tr.to)) (reached.add(tr.to), queue.push(tr.to));
    }
    for (const s of statuses) if (!reached.has(s.code)) problems.push(`Statut inaccessible depuis le statut initial : « ${s.code} ».`);
  }
  for (const s of statuses.filter((x) => !x.final))
    if (!transitions.some((tr) => tr.from === s.code))
      problems.push(`Impasse : le statut « ${s.code} » n’a aucune transition sortante et n’est pas final.`);
  return problems;
}

export const findTransition = (lc, from, to) => (lc.transitions ?? []).find((tr) => tr.from === from && tr.to === to);
export const stageOf = (lc, statusCode) => {
  const status = (lc.statuses ?? []).find((s) => s.code === statusCode);
  return status ? (lc.stages ?? []).find((s) => s.code === status.stage) : undefined;
};

/**
 * Décision sur une transition de statut.
 * @returns {{ allowed: true, requiresReason: boolean, approval: {roles: string[]}|null, unchanged?: true } | { allowed: false, code: string, message: string }}
 *   `approval` : approbation à obtenir avant d'appliquer (nulle si le demandeur a lui-même un rôle d'approbateur).
 */
export function evaluateTransition(lc, { from, to, role }) {
  if (from === to) return { allowed: true, requiresReason: false, approval: null, unchanged: true };
  const tr = findTransition(lc, from, to);
  if (!tr)
    return {
      allowed: false,
      code: 'E_VALIDATION',
      message: `Transition non autorisée : « ${from} » → « ${to} » n’existe pas dans le cycle de vie.`,
    };
  if (!tr.roles.includes(role))
    return {
      allowed: false,
      code: 'E_FORBIDDEN',
      message: `Votre profil n’est pas autorisé à effectuer la transition « ${from} » → « ${to} ».`,
    };
  const approval = tr.approval && !tr.approval.roles.includes(role) ? { roles: [...tr.approval.roles] } : null;
  return { allowed: true, requiresReason: tr.requireReason === true, approval };
}

const pairOf = (tr) => `${tr.from} → ${tr.to}`;

export function diffLifecycles(before, after) {
  const bs = new Set((before.statuses ?? []).map((s) => s.code));
  const as = new Set((after.statuses ?? []).map((s) => s.code));
  const bt = new Map(
    (before.transitions ?? []).map((tr) => [
      pairOf(tr),
      canonicalize({ roles: tr.roles, requireReason: tr.requireReason ?? false, approval: tr.approval ?? null }),
    ]),
  );
  const at = new Map(
    (after.transitions ?? []).map((tr) => [
      pairOf(tr),
      canonicalize({ roles: tr.roles, requireReason: tr.requireReason ?? false, approval: tr.approval ?? null }),
    ]),
  );
  return {
    statusesAdded: [...as].filter((c) => !bs.has(c)),
    statusesRemoved: [...bs].filter((c) => !as.has(c)),
    transitionsAdded: [...at.keys()].filter((k) => !bt.has(k)),
    transitionsRemoved: [...bt.keys()].filter((k) => !at.has(k)),
    transitionsChanged: [...at.keys()].filter((k) => bt.has(k) && bt.get(k) !== at.get(k)),
  };
}
