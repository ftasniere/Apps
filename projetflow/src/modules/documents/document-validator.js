/** Validation d'un document avant enregistrement : erreurs par champ, en français. Fonction PURE. */
import { isIsoDate } from '../projects/project-validator.js';
import { normalizeText } from '../../core/text.js';
import { safeHref } from '../../core/safe-link.js';
import { CONFIDENTIALITY_LEVELS, DOC_STATUSES, LANGUAGES, LIMITS, LINK_TYPES, SOURCE_TYPES } from './document-model.js';

const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const codes = (items) => items.map((i) => i.code);
const CHECKSUM = /^sha256:[0-9a-f]{64}$/;

/**
 * @param {object} doc
 * @param {{ resourceIds?: Set<string>, typeCodes?: Set<string>, categoryCodes?: Set<string>, otherCodes?: string[] }} [ctx]
 *   `otherCodes` : codes des AUTRES documents du projet (unicité).
 */
export function validateDocument(doc, { resourceIds = null, typeCodes = null, categoryCodes = null, otherCodes = [] } = {}) {
  const errors = {};
  const fail = (path, message) => {
    errors[path] ??= message;
  };
  const known = (id) => !resourceIds || resourceIds.has(id);

  if (blank(doc.title)) fail('title', 'Le titre est obligatoire.');
  else if (String(doc.title).length > LIMITS.title) fail('title', `Le titre ne doit pas dépasser ${LIMITS.title} caractères.`);
  if (blank(doc.type)) fail('type', 'Le type est obligatoire.');
  else if (typeCodes && !typeCodes.has(doc.type)) fail('type', 'Type de document inconnu.');
  if (blank(doc.projectId)) fail('projectId', 'Le projet est obligatoire.');
  if (blank(doc.status)) fail('status', 'Le statut est obligatoire.');
  else if (!codes(DOC_STATUSES).includes(doc.status)) fail('status', 'Statut inconnu.');

  if (!blank(doc.category) && categoryCodes && !categoryCodes.has(doc.category)) fail('category', 'Catégorie inconnue.');
  if (!blank(doc.confidentiality) && !codes(CONFIDENTIALITY_LEVELS).includes(doc.confidentiality))
    fail('confidentiality', 'Niveau de confidentialité inconnu.');
  if (!blank(doc.language) && !codes(LANGUAGES).includes(doc.language)) fail('language', 'Langue non disponible.');
  if (!blank(doc.sourceType) && !codes(SOURCE_TYPES).includes(doc.sourceType)) fail('sourceType', 'Type de source inconnu.');
  if (!blank(doc.code) && otherCodes.some((c) => normalizeText(c) === normalizeText(doc.code)))
    fail('code', 'Ce code est déjà utilisé par un autre document.');

  // Source : jamais d'adresse exécutable (javascript:, data:, file:…), seulement http ou https.
  if (!blank(doc.sourceUrl) && !safeHref(doc.sourceUrl))
    fail('sourceUrl', 'Lien invalide : seules les adresses http ou https sont acceptées.');

  // Chemin d'un fichier généré dans le dossier de données : relatif, sans remontée ni caractère de contrôle.
  if (!blank(doc.sourcePath) && !/^[A-Za-z0-9][A-Za-z0-9._ -]*(\/[A-Za-z0-9][A-Za-z0-9._ -]*){0,3}$/.test(doc.sourcePath))
    fail('sourcePath', 'Chemin du fichier invalide.');
  if (!blank(doc.fromTemplate) && typeof doc.fromTemplate !== 'string') fail('fromTemplate', 'Modèle invalide.');

  for (const field of ['authorId', 'validatorId', 'ownerId', 'diffuserId'])
    if (!blank(doc[field]) && !known(doc[field])) fail(field, 'Personne introuvable.');
  for (const field of ['contributors', 'reviewers']) {
    if (!Array.isArray(doc[field] ?? [])) fail(field, 'Liste de personnes attendue.');
    else if ((doc[field] ?? []).some((id) => !known(id))) fail(field, 'Une personne de la liste est introuvable.');
    else if (new Set(doc[field]).size !== (doc[field] ?? []).length) fail(field, 'Une personne figure deux fois dans la liste.');
  }
  for (const field of ['tags', 'keywords']) {
    const list = doc[field] ?? [];
    if (!Array.isArray(list) || list.some((t) => typeof t !== 'string' || !t.trim() || t.length > 40))
      fail(field, 'Chaque élément doit être un texte de 1 à 40 caractères.');
    else if (list.length > LIMITS.tags) fail(field, `Au plus ${LIMITS.tags} éléments.`);
  }
  if (!blank(doc.expiresAt) && !isIsoDate(doc.expiresAt)) fail('expiresAt', 'Date invalide : format attendu AAAA-MM-JJ.');
  if (
    doc.retentionYears !== undefined &&
    doc.retentionYears !== null &&
    (!Number.isInteger(doc.retentionYears) || doc.retentionYears < 0 || doc.retentionYears > 100)
  )
    fail('retentionYears', 'La durée de conservation est un nombre entier d’années (0 à 100).');
  if (!blank(doc.checksum) && !CHECKSUM.test(doc.checksum))
    fail('checksum', 'Empreinte invalide : format attendu sha256:<64 caractères hexadécimaux>.');
  if (doc.fileSize !== undefined && doc.fileSize !== null && (!Number.isInteger(doc.fileSize) || doc.fileSize < 0))
    fail('fileSize', 'La taille du fichier est un nombre entier d’octets.');
  if (!blank(doc.mimeType) && !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(doc.mimeType)) fail('mimeType', 'Type MIME invalide.');
  if (doc.indexedText && String(doc.indexedText).length > LIMITS.indexedText)
    fail('indexedText', `Le texte indexé ne doit pas dépasser ${LIMITS.indexedText} caractères.`);

  const links = doc.linkedEntities ?? [];
  if (!Array.isArray(links)) fail('linkedEntities', 'Liste de liens attendue.');
  else {
    const seen = new Set();
    for (const link of links) {
      if (!codes(LINK_TYPES).includes(link?.type) || blank(link?.id))
        fail('linkedEntities', 'Un lien doit indiquer un type connu et un identifiant.');
      else if (seen.has(`${link.type}:${link.id}`)) fail('linkedEntities', 'Un lien figure en doublon.');
      seen.add(`${link?.type}:${link?.id}`);
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
