/**
 * Analyse JSON des fichiers venant du dossier partagé (modifiables hors application) : toute clé réservée
 * (`__proto__`, `constructor`, `prototype`) est refusée, à n'importe quelle profondeur. Seules les CLÉS sont contrôlées :
 * le texte d'une valeur peut contenir ces mots. Évite qu'une fusion (`Object.assign`) change le prototype d'un objet.
 */
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function parseJson(text) {
  return JSON.parse(text, (key, value) => {
    if (RESERVED_KEYS.has(key)) throw new SyntaxError(`Clé réservée interdite : ${key}`);
    return value;
  });
}
