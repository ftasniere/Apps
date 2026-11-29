/**
 * Modèle « Communication projet » : vocabulaires, cycle de vie d'une communication, matrice des parties prenantes, couverture,
 * récurrence et préparation de diffusion. Fonctions PURES (aucun accès aux données, aucun envoi).
 * ProjetFlow n'envoie rien : la diffusion est PRÉPARÉE (lien de messagerie, texte à copier) puis enregistrée après confirmation.
 */
import { canonicalize, sha256Hex } from '../../data/envelope.js';

const freeze = (items) => Object.freeze(items.map((i) => Object.freeze({ ...i })));

export const COMM_TYPES = freeze([
  { code: 'announcement', label: 'Annonce' },
  { code: 'minutes', label: 'Compte rendu' },
  { code: 'info_note', label: 'Note d’information' },
  { code: 'decision', label: 'Décision' },
  { code: 'alert', label: 'Alerte' },
  { code: 'invitation', label: 'Invitation' },
  { code: 'progress_report', label: 'Rapport d’avancement' },
  { code: 'newsletter', label: 'Newsletter' },
]);
export const AUDIENCES = freeze([
  { code: 'sponsor', label: 'Sponsor' },
  { code: 'steering_committee', label: 'Comité de pilotage' },
  { code: 'project_team', label: 'Équipe projet' },
  { code: 'management', label: 'Direction' },
  { code: 'users', label: 'Utilisateurs' },
  { code: 'customers', label: 'Clients' },
  { code: 'suppliers', label: 'Prestataires' },
  { code: 'institutions', label: 'Institutions' },
]);
/** Canaux d'une communication. `delivery` : ce que l'application peut réellement faire (jamais d'envoi automatique). */
export const CHANNELS = freeze([
  { code: 'meeting', label: 'Réunion', delivery: 'manual' },
  { code: 'email', label: 'E-mail', delivery: 'mailto' },
  { code: 'teams', label: 'Teams', delivery: 'copy' },
  { code: 'sharepoint', label: 'SharePoint', delivery: 'manual' },
  { code: 'intranet', label: 'Intranet', delivery: 'manual' },
  { code: 'newsletter', label: 'Newsletter', delivery: 'manual' },
  { code: 'display', label: 'Affichage', delivery: 'manual' },
  { code: 'presentation', label: 'Présentation', delivery: 'manual' },
]);
/** Canaux d'une notification : seule la notification dans l'application est réelle ; le webhook reste inactif (adresse = secret). */
export const NOTIFICATION_CHANNELS = freeze([
  { code: 'in_app', label: 'Notification dans l’application', delivery: 'internal' },
  { code: 'email', label: 'E-mail', delivery: 'mailto' },
  { code: 'teams', label: 'Teams', delivery: 'copy' },
  { code: 'webhook', label: 'Webhook (non disponible)', delivery: 'inactive' },
]);
export const FREQUENCIES = freeze([
  { code: 'once', label: 'Ponctuelle', days: null },
  { code: 'weekly', label: 'Hebdomadaire', days: 7 },
  { code: 'monthly', label: 'Mensuelle', days: 31 },
  { code: 'quarterly', label: 'Trimestrielle', days: 92 },
]);
export const SUPPORT_LEVELS = freeze([
  { code: 'opponent', label: 'Opposé', rank: 1 },
  { code: 'reluctant', label: 'Réservé', rank: 2 },
  { code: 'neutral', label: 'Neutre', rank: 3 },
  { code: 'supporter', label: 'Favorable', rank: 4 },
  { code: 'champion', label: 'Promoteur', rank: 5 },
]);
export const MEETING_TYPES = freeze([
  { code: 'steering', label: 'Comité de pilotage' },
  { code: 'project_review', label: 'Revue de projet' },
  { code: 'workshop', label: 'Atelier' },
  { code: 'team_point', label: 'Point d’équipe' },
  { code: 'risk_review', label: 'Revue de risques' },
]);
export const LINK_TYPES = freeze([
  { code: 'document', label: 'Document' },
  { code: 'decision', label: 'Décision' },
  { code: 'risk', label: 'Risque' },
  { code: 'milestone', label: 'Jalon' },
  { code: 'meeting', label: 'Réunion' },
]);
export const COMM_STATUSES = freeze([
  { code: 'draft', label: 'Brouillon' },
  { code: 'in_review', label: 'En revue' },
  { code: 'validated', label: 'Validé' },
  { code: 'scheduled', label: 'Programmé' },
  { code: 'sent', label: 'Envoyé' },
  { code: 'archived', label: 'Archivé' },
]);

/** Plafonds : bornent la taille des fichiers JSON. */
export const LIMITS = Object.freeze({
  title: 160,
  content: 20_000,
  recipients: 200,
  audit: 100,
  interactions: 100,
  items: 200,
  attachments: 20,
  agenda: 50,
  actions: 100,
});

export const labelOf = (items, code) => items.find((i) => i.code === code)?.label ?? code ?? '—';
export const codesOf = (items) => items.map((i) => i.code);

/** Transitions d'une communication. La diffusion (`sent`) n'est atteignable QUE depuis « validé » ou « programmé ». */
export const TRANSITIONS = Object.freeze({
  draft: ['in_review'],
  in_review: ['validated', 'draft'],
  validated: ['scheduled', 'sent', 'draft'],
  scheduled: ['sent', 'validated', 'draft'],
  sent: ['archived'],
  archived: [],
});
export const canTransition = (from, to) => (TRANSITIONS[from] ?? []).includes(to);
/** Champs dont la modification invalide une validation (le contenu validé n'est plus celui qui sera diffusé). */
export const CONTENT_FIELDS = Object.freeze(['type', 'title', 'audience', 'channel', 'content', 'stakeholders']);
export const isEditable = (status) => ['draft', 'in_review', 'validated', 'scheduled'].includes(status);

/** Empreinte du contenu soumis à validation : la diffusion exige la même (aucune modification après validation). */
export async function fingerprintOf(comm) {
  return `sha256:${await sha256Hex(
    canonicalize({
      id: comm.id,
      type: comm.type,
      title: comm.title,
      audience: comm.audience,
      channel: comm.channel,
      content: comm.content ?? '',
      stakeholders: [...(comm.stakeholders ?? [])].sort(),
    }),
  )}`;
}

/** Statut AFFICHÉ : une communication validée ou programmée dont la date est passée est « en retard » (indicateur, jamais réécrit). */
export function isLate(comm, today) {
  if (!['validated', 'scheduled', 'in_review', 'draft'].includes(comm.status) || !comm.scheduledAt) return false;
  return comm.scheduledAt.slice(0, 10) < today;
}

// --- Parties prenantes ---------------------------------------------------------------------------------------------------------
export const QUADRANTS = freeze([
  { code: 'manage_closely', label: 'Gérer de près', hint: 'Influence forte, intérêt fort' },
  { code: 'keep_satisfied', label: 'Tenir satisfait', hint: 'Influence forte, intérêt faible' },
  { code: 'keep_informed', label: 'Tenir informé', hint: 'Influence faible, intérêt fort' },
  { code: 'monitor', label: 'Surveiller', hint: 'Influence faible, intérêt faible' },
]);
export const DEFAULT_THRESHOLD = 3;
/** Quadrant d'une partie prenante : un score égal ou supérieur au seuil est « fort ». */
export function quadrantOf({ influence, interest }, threshold = DEFAULT_THRESHOLD) {
  const highInfluence = influence >= threshold;
  const highInterest = interest >= threshold;
  if (highInfluence && highInterest) return 'manage_closely';
  if (highInfluence) return 'keep_satisfied';
  if (highInterest) return 'keep_informed';
  return 'monitor';
}
/** Grille 5×5 : chaque cellule liste les parties prenantes actives placées à (influence, intérêt). */
export function buildMatrix(stakeholders, threshold = DEFAULT_THRESHOLD) {
  const active = stakeholders.filter((s) => !s.deletedAt);
  const cells = [];
  for (let influence = 5; influence >= 1; influence -= 1)
    for (let interest = 1; interest <= 5; interest += 1)
      cells.push({
        influence,
        interest,
        quadrant: quadrantOf({ influence, interest }, threshold),
        items: active.filter((s) => s.influence === influence && s.interest === interest),
      });
  const quadrants = Object.fromEntries(QUADRANTS.map((q) => [q.code, []]));
  for (const s of active) quadrants[quadrantOf(s, threshold)].push(s);
  return { cells, quadrants, total: active.length };
}
/** Impact d'une partie prenante = influence × intérêt (1 à 25) ; sert à classer les « plus impactées ». */
export const impactOf = (s) => (s.influence ?? 0) * (s.interest ?? 0);

/**
 * Couverture de la communication : part des parties prenantes actives ayant reçu au moins une communication ENVOYÉE
 * dans leur fréquence attendue (ponctuelle : jamais « en retard », mais doit avoir été informée une fois).
 */
export function coverage(stakeholders, communications, today) {
  const active = stakeholders.filter((s) => !s.deletedAt);
  const sent = communications.filter((c) => c.status === 'sent' && c.sentAt);
  const day = (iso) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  // Dernier envoi par partie prenante en un seul passage (et non un filtre par personne : O(n × m) devenait lent à 2 000 × 2 500).
  const lastSent = new Map();
  for (const c of sent)
    for (const id of c.stakeholders ?? []) if (!lastSent.has(id) || c.sentAt > lastSent.get(id)) lastSent.set(id, c.sentAt);
  const rows = active.map((s) => {
    const last = lastSent.get(s.id);
    const interval = FREQUENCIES.find((f) => f.code === (s.communicationFrequency ?? 'once'))?.days ?? null;
    const covered = Boolean(last) && (interval === null || (day(today) - day(last)) / 86_400_000 <= interval);
    return { id: s.id, name: s.name, last: last ?? null, covered };
  });
  const covered = rows.filter((r) => r.covered).length;
  return { rows, covered, total: rows.length, rate: rows.length ? Math.round((covered / rows.length) * 100) : null };
}

// --- Récurrence ----------------------------------------------------------------------------------------------------------------
/** Dates (AAAA-MM-JJ) des occurrences d'une communication récurrente entre `from` et `to` (calculées, jamais stockées). */
export function occurrences(comm, from, to, max = 120) {
  const start = comm.scheduledAt?.slice(0, 10);
  const rule = comm.recurrence;
  if (!start || !rule || rule.frequency === 'once') return start && start >= from && start <= to ? [start] : [];
  const days = FREQUENCIES.find((f) => f.code === rule.frequency)?.days;
  if (!days) return [];
  const end = rule.until && rule.until < to ? rule.until : to;
  const [y, m, d] = start.split('-').map(Number);
  const step = rule.frequency === 'monthly' ? 1 : rule.frequency === 'quarterly' ? 3 : 0;
  const out = [];
  for (let n = 0; n < max * 4 && out.length < max; n += 1) {
    let iso;
    if (step) {
      // Mois suivants : le jour est ramené au dernier jour du mois (31 janvier → 28 février), jamais reporté au mois d'après.
      const index = m - 1 + n * step;
      const year = y + Math.floor(index / 12);
      const month = index % 12;
      const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      iso = new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
    } else iso = new Date(Date.UTC(y, m - 1, d + n * days)).toISOString().slice(0, 10);
    if (iso > end) break;
    if (iso >= from) out.push(iso);
  }
  return out;
}

// --- Préparation de diffusion ---------------------------------------------------------------------------------------------------
export const isEmail = (text) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(String(text ?? '').trim());
const MAILTO_BODY_MAX = 1500;

/**
 * Prépare la diffusion SANS rien envoyer : lien `mailto:` (adresses en copie cachée), texte à copier, ou consigne manuelle.
 * @returns {{ mode: string, mailto?: string, text: string, recipients: string[], truncated: boolean }}
 */
export function prepareDelivery(comm, recipients = []) {
  const mode = CHANNELS.find((c) => c.code === comm.channel)?.delivery ?? 'manual';
  const text = `${comm.title}\n\n${comm.content ?? ''}`.trim();
  const addresses = [...new Set(recipients.filter(isEmail).map((a) => a.trim()))];
  if (mode !== 'mailto') return { mode, text, recipients: addresses, truncated: false };
  const truncated = (comm.content ?? '').length > MAILTO_BODY_MAX;
  const body = truncated ? `${comm.content.slice(0, MAILTO_BODY_MAX)}…` : (comm.content ?? '');
  const query = `subject=${encodeURIComponent(comm.title)}&body=${encodeURIComponent(body)}${addresses.length ? `&bcc=${encodeURIComponent(addresses.join(','))}` : ''}`;
  return { mode, mailto: `mailto:?${query}`, text, recipients: addresses, truncated };
}

// --- Vocabulaire fermé des modèles de message ------------------------------------------------------------------------------------
const v = (name, label) => Object.freeze({ name, label });
export const MESSAGE_VARIABLES = Object.freeze([
  v('projet.nom', 'Nom du projet'),
  v('projet.code', 'Code du projet'),
  v('projet.chef', 'Chef de projet'),
  v('projet.sponsor', 'Sponsor'),
  v('projet.phase', 'Phase'),
  v('projet.statut', 'Statut'),
  v('projet.avancement', 'Avancement'),
  v('organisation.nom', 'Nom de l’organisation'),
  v('date.jour', 'Date du jour'),
  v('communication.objet', 'Objet de la communication'),
  v('communication.audience', 'Audience'),
  v('communication.canal', 'Canal'),
  v('communication.responsable', 'Responsable'),
  v('reunion.titre', 'Titre de la réunion'),
  v('reunion.type', 'Type de réunion'),
  v('reunion.date', 'Date de la réunion'),
  v('reunion.heure', 'Heure de la réunion'),
  v('reunion.lieu', 'Lieu ou lien'),
  v('reunion.animateur', 'Animateur'),
  v('reunion.secretaire', 'Secrétaire'),
  v('decision.sujet', 'Sujet de la décision'),
  v('decision.statut', 'Statut de la décision'),
  v('decision.date', 'Date de la décision'),
  v('decision.resultat', 'Résultat de la décision'),
  v('risque.titre', 'Titre du risque'),
  v('risque.criticite', 'Criticité du risque'),
  v('risque.statut', 'Statut du risque'),
  v('risque.responsable', 'Responsable du risque'),
]);
export const MESSAGE_BLOCKS = Object.freeze({
  participants: Object.freeze([
    ['nom', 'Nom'],
    ['presence', 'Présence'],
  ]),
  points: Object.freeze([
    ['titre', 'Titre du point'],
    ['notes', 'Notes'],
  ]),
  decisions: Object.freeze([
    ['sujet', 'Sujet'],
    ['statut', 'Statut'],
    ['date', 'Date'],
  ]),
  actions: Object.freeze([
    ['titre', 'Action'],
    ['responsable', 'Responsable'],
    ['echeance', 'Échéance'],
  ]),
  risques: Object.freeze([
    ['titre', 'Titre du risque'],
    ['criticite', 'Criticité'],
    ['statut', 'Statut'],
  ]),
  jalons: Object.freeze([
    ['nom', 'Nom du jalon'],
    ['date', 'Date'],
  ]),
});
