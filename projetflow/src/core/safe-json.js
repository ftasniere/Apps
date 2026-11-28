/**
 * Analyse JSON des fichiers venant du dossier partagé (modifiables hors application) : la clé `__proto__`, à n'importe quelle
 * profondeur, est refusée. C'est la seule clé de données qui change le prototype d'un objet lors d'une fusion (`Object.assign`) :
 * `constructor` et `prototype` restent de simples propriétés (un champ personnalisé peut légitimement s'appeler ainsi côté
 * fichier ; la création de tels champs est refusée par la validation, voir `custom-field-rules.js`). Seules les CLÉS sont
 * contrôlées : le texte d'une valeur peut contenir ce mot.
 */
const FORBIDDEN_KEY = '__proto__';

export function parseJson(text) {
  return JSON.parse(text, (key, value) => {
    if (key === FORBIDDEN_KEY) throw new SyntaxError(`Clé interdite : ${FORBIDDEN_KEY}`);
    return value;
  });
}
