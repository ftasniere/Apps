/** Validation des enregistrements « Communication projet » : messages en français, un par champ. Fonctions pures. */
import { isSafeLink } from '../../core/safe-link.js';
import { isIsoDate } from '../governance/risk-model.js';
import {
  AUDIENCES,
  CHANNELS,
  COMM_STATUSES,
  COMM_TYPES,
  FREQUENCIES,
  LIMITS,
  LINK_TYPES,
  MEETING_TYPES,
  SUPPORT_LEVELS,
  codesOf,
} from './communication-model.js';

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const isDateTime = (v) =>
  typeof v === 'string' && (isIsoDate(v) || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && !Number.isNaN(Date.parse(v))));
const oneOf = (items) => (value) => codesOf(items).includes(value);

function checkAttachments(list, errors, key = 'attachments') {
  if (!Array.isArray(list ?? [])) return void (errors[key] = 'Liste de pièces jointes attendue.');
  if ((list ?? []).length > LIMITS.attachments) errors[key] = `Au plus ${LIMITS.attachments} pièces jointes.`;
  (list ?? []).forEach((a, i) => {
    if (blank(a?.name)) errors[`${key}.${i}.name`] = 'Le nom de la pièce jointe est obligatoire.';
    if (!blank(a?.link) && !isSafeLink(a.link))
      errors[`${key}.${i}.link`] = 'Lien invalide : seules les adresses http ou https sont acceptées.';
  });
}

/** @param {{ resourceIds?: Set<string>, stakeholderIds?: Set<string> }} ctx références connues (absentes : non contrôlées) */
export function validateCommunication(c, ctx = {}) {
  const errors = {};
  const known = (id) => !ctx.resourceIds || ctx.resourceIds.has(id);
  if (blank(c.title)) errors.title = 'L’objet de la communication est obligatoire.';
  else if (c.title.length > LIMITS.title) errors.title = `L’objet ne doit pas dépasser ${LIMITS.title} caractères.`;
  if (!oneOf(COMM_TYPES)(c.type)) errors.type = 'Le type de communication est obligatoire.';
  if (!oneOf(AUDIENCES)(c.audience)) errors.audience = 'L’audience est obligatoire.';
  if (!oneOf(CHANNELS)(c.channel)) errors.channel = 'Le canal est obligatoire.';
  if (!oneOf(COMM_STATUSES)(c.status)) errors.status = 'Statut inconnu.';
  if (!blank(c.scheduledAt) && !isDateTime(c.scheduledAt)) errors.scheduledAt = 'Date de diffusion invalide (AAAA-MM-JJ ou date et heure).';
  for (const field of ['ownerId', 'approverId']) if (!blank(c[field]) && !known(c[field])) errors[field] = 'Personne introuvable.';
  if (String(c.content ?? '').length > LIMITS.content)
    errors.content = `Le message ne doit pas dépasser ${LIMITS.content.toLocaleString('fr-FR')} caractères.`;
  const people = c.stakeholders ?? [];
  if (!Array.isArray(people)) errors.stakeholders = 'Liste de destinataires attendue.';
  else if (people.length > LIMITS.recipients) errors.stakeholders = `Au plus ${LIMITS.recipients} destinataires.`;
  else if (new Set(people).size !== people.length) errors.stakeholders = 'Un destinataire figure deux fois dans la liste.';
  else if (ctx.stakeholderIds && people.some((id) => !ctx.stakeholderIds.has(id))) errors.stakeholders = 'Un destinataire est introuvable.';
  checkAttachments(c.attachments, errors);
  const links = c.linkedEntities ?? [];
  if (!Array.isArray(links)) errors.linkedEntities = 'Liste de liens attendue.';
  else {
    if (links.some((l) => !oneOf(LINK_TYPES)(l?.type) || blank(l?.id))) errors.linkedEntities = 'Lien invalide.';
    else if (new Set(links.map((l) => `${l.type}:${l.id}`)).size !== links.length) errors.linkedEntities = 'Un objet est lié deux fois.';
  }
  if (c.recurrence) {
    if (!oneOf(FREQUENCIES)(c.recurrence.frequency)) errors.recurrence = 'Fréquence de récurrence inconnue.';
    else if (!blank(c.recurrence.until) && !isIsoDate(c.recurrence.until)) errors.recurrence = 'Date de fin de récurrence invalide.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateStakeholder(s, ctx = {}) {
  const errors = {};
  const known = (id) => !ctx.resourceIds || ctx.resourceIds.has(id);
  if (blank(s.name)) errors.name = 'Le nom de la partie prenante est obligatoire.';
  else if (s.name.length > 120) errors.name = 'Le nom ne doit pas dépasser 120 caractères.';
  for (const key of ['influence', 'interest'])
    if (!Number.isInteger(s[key]) || s[key] < 1 || s[key] > 5) errors[key] = 'Valeur de 1 à 5 attendue.';
  if (!blank(s.supportLevel) && !oneOf(SUPPORT_LEVELS)(s.supportLevel)) errors.supportLevel = 'Niveau de soutien inconnu.';
  if (!blank(s.preferredChannel) && !oneOf(CHANNELS)(s.preferredChannel)) errors.preferredChannel = 'Canal préféré inconnu.';
  if (!blank(s.communicationFrequency) && !oneOf(FREQUENCIES)(s.communicationFrequency))
    errors.communicationFrequency = 'Fréquence de communication inconnue.';
  if (String(s.contactReference ?? '').length > 200)
    errors.contactReference = 'La référence de contact ne doit pas dépasser 200 caractères.';
  if (String(s.notes ?? '').length > 2000) errors.notes = 'Les notes ne doivent pas dépasser 2 000 caractères.';
  if (s.consent) {
    if (typeof s.consent.given !== 'boolean') errors.consent = 'Consentement : oui ou non attendu.';
    else if (!blank(s.consent.date) && !isIsoDate(s.consent.date)) errors.consent = 'Date de consentement invalide.';
  }
  (s.engagement?.actions ?? []).forEach((a, i) => {
    if (blank(a.title)) errors[`engagement.${i}.title`] = 'Le titre de l’action d’engagement est obligatoire.';
    if (!blank(a.ownerId) && !known(a.ownerId)) errors[`engagement.${i}.ownerId`] = 'Responsable introuvable.';
    if (!blank(a.dueDate) && !isIsoDate(a.dueDate)) errors[`engagement.${i}.dueDate`] = 'Échéance invalide.';
  });
  (s.interactions ?? []).forEach((it, i) => {
    if (!isIsoDate(it.date)) errors[`interactions.${i}.date`] = 'Date d’interaction invalide.';
    if (blank(it.summary)) errors[`interactions.${i}.summary`] = 'Le résumé de l’interaction est obligatoire.';
  });
  if ((s.interactions ?? []).length > LIMITS.interactions) errors.interactions = `Au plus ${LIMITS.interactions} interactions conservées.`;
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validatePlan(p, ctx = {}) {
  const errors = {};
  const known = (id) => !ctx.resourceIds || ctx.resourceIds.has(id);
  const texts = (list, key, label) => {
    if (!Array.isArray(list ?? [])) errors[key] = `${label} : liste attendue.`;
    else if ((list ?? []).some((t) => blank(t) || String(t).length > 300))
      errors[key] = `${label} : chaque élément doit contenir de 1 à 300 caractères.`;
  };
  texts(p.objectives, 'objectives', 'Objectifs');
  if ((p.audiences ?? []).some((a) => !oneOf(AUDIENCES)(a))) errors.audiences = 'Audience inconnue.';
  (p.keyMessages ?? []).forEach((m, i) => {
    if (!oneOf(AUDIENCES)(m.audience)) errors[`keyMessages.${i}.audience`] = 'Audience inconnue.';
    if (blank(m.message)) errors[`keyMessages.${i}.message`] = 'Le message clé est obligatoire.';
  });
  if ((p.channels ?? []).some((c) => !oneOf(CHANNELS)(c))) errors.channels = 'Canal inconnu.';
  if (!blank(p.frequency) && !oneOf(FREQUENCIES)(p.frequency)) errors.frequency = 'Fréquence inconnue.';
  if (!blank(p.ownerId) && !known(p.ownerId)) errors.ownerId = 'Responsable de la communication introuvable.';
  if ((p.items ?? []).length > LIMITS.items) errors.items = `Au plus ${LIMITS.items} éléments planifiés.`;
  (p.items ?? []).forEach((it, i) => {
    if (blank(it.title)) errors[`items.${i}.title`] = 'Le titre de l’élément est obligatoire.';
    if (!blank(it.audience) && !oneOf(AUDIENCES)(it.audience)) errors[`items.${i}.audience`] = 'Audience inconnue.';
    if (!blank(it.channel) && !oneOf(CHANNELS)(it.channel)) errors[`items.${i}.channel`] = 'Canal inconnu.';
    if (!blank(it.frequency) && !oneOf(FREQUENCIES)(it.frequency)) errors[`items.${i}.frequency`] = 'Fréquence inconnue.';
    if (!blank(it.ownerId) && !known(it.ownerId)) errors[`items.${i}.ownerId`] = 'Responsable introuvable.';
    if (!blank(it.dueDate) && !isDateTime(it.dueDate)) errors[`items.${i}.dueDate`] = 'Date invalide.';
    if (it.attachment?.link && !isSafeLink(it.attachment.link))
      errors[`items.${i}.attachment`] = 'Lien invalide : seules les adresses http ou https sont acceptées.';
  });
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateMeeting(m, ctx = {}) {
  const errors = {};
  const known = (id) => !ctx.resourceIds || ctx.resourceIds.has(id);
  if (blank(m.title)) errors.title = 'Le titre de la réunion est obligatoire.';
  if (!oneOf(MEETING_TYPES)(m.type)) errors.type = 'Le type de réunion est obligatoire.';
  if (!isDateTime(m.scheduledAt) || !String(m.scheduledAt).includes('T'))
    errors.scheduledAt = 'La date et l’heure de la réunion sont obligatoires.';
  if (blank(m.organizerId)) errors.organizerId = 'L’animateur est obligatoire.';
  else if (!known(m.organizerId)) errors.organizerId = 'Animateur introuvable.';
  if (!blank(m.secretaryId) && !known(m.secretaryId)) errors.secretaryId = 'Secrétaire introuvable.';
  if (!Array.isArray(m.agenda) || !m.agenda.length) errors.agenda = 'L’ordre du jour doit contenir au moins un point.';
  (m.agenda ?? []).forEach((a, i) => {
    if (blank(a.title)) errors[`agenda.${i}.title`] = 'Le point d’ordre du jour a besoin d’un titre.';
  });
  if (m.duration !== undefined && m.duration !== null && (!Number.isInteger(m.duration) || m.duration < 1 || m.duration > 1440))
    errors.duration = 'Durée de 1 à 1 440 minutes.';
  if (!blank(m.meetingUrl) && !isSafeLink(m.meetingUrl))
    errors.meetingUrl = 'Lien invalide : seules les adresses http ou https sont acceptées.';
  for (const key of ['participants', 'absentees']) {
    const list = m[key] ?? [];
    if (!Array.isArray(list)) errors[key] = 'Liste de personnes attendue.';
    else if (list.some((id) => !known(id))) errors[key] = 'Une personne de la liste est introuvable.';
    else if (new Set(list).size !== list.length) errors[key] = 'Une personne figure deux fois dans la liste.';
  }
  const present = new Set(m.participants ?? []);
  if ((m.absentees ?? []).some((id) => present.has(id))) errors.absentees = 'Une personne ne peut être à la fois participante et absente.';
  (m.actions ?? []).forEach((a, i) => {
    if (blank(a.title)) errors[`actions.${i}.title`] = 'Le titre de l’action est obligatoire.';
    if (blank(a.ownerId)) errors[`actions.${i}.ownerId`] = 'Le responsable de l’action est obligatoire.';
    else if (!known(a.ownerId)) errors[`actions.${i}.ownerId`] = 'Responsable introuvable.';
    if (!isIsoDate(a.dueDate)) errors[`actions.${i}.dueDate`] = 'L’échéance de l’action est obligatoire (AAAA-MM-JJ).';
  });
  if ((m.actions ?? []).length > LIMITS.actions) errors.actions = `Au plus ${LIMITS.actions} actions.`;
  checkAttachments(m.attachments, errors);
  return { valid: Object.keys(errors).length === 0, errors };
}
