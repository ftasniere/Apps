# Boîte à outils méthodologique

Base de connaissances de **fiches de méthode** (PMBOK, PRINCE2, agilité…) : bibliothèque, recherche, circuit éditorial, recommandations contextuelles, modèles associés et création de tâches, risques, décisions et documents depuis une fiche. Les rôles ne protègent pas les données : seul le partage du dossier OneDrive le fait (voir `docs/security.md`).

## Données (trois fichiers, schéma v1)

| Fichier                      | Contenu                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `methodology.json`           | `cards` (une fiche = un enregistrement, `versions[]` = instantanés), `settings`           |
| `methodology-taxonomy.json`  | `taxonomy` (listes, correspondance des phases, documents attendus), `recommendationRules` |
| `methodology-templates.json` | `templates` (document, checklist, tableau, formulaire, lien)                              |

Aucune fiche n'est fournie par défaut : la bibliothèque se remplit par création ou import JSON. Seules les **listes de référence** (phases, catégories, types, maturité, rôles, normes) ont des valeurs par défaut en code, remplaçables par l'Administrateur ; un code utilisé par une fiche ne se supprime pas, il se désactive.

## Cycle de vie

`brouillon → en revue → à valider → validée → publiée → obsolète → archivée` (+ `supprimée`, suppression **logique**, Administrateur). Un brouillon seul est modifiable. « Dépublier », « Nouvelle version » et « Restaurer une version » créent une **nouvelle version** (motif obligatoire) : rien n'est écrasé. La publication exige la validation, sauf dérogation paramétrable avec motif. Un verrou d'édition (bail de 30 minutes par défaut) évite les modifications simultanées.

Les Utilisateurs ne voient que les fiches **publiées ou obsolètes**.

## Droits

Matrice figée dans `src/security/permissions.js` (`methodology.*`). L'Administrateur peut **restreindre** le rôle autorisé pour créer, modifier, revoir, valider, publier et supprimer ; il ne peut jamais **élargir** un droit ni se retirer un droit. La suppression reste réservée à l'Administrateur.

## Services (`src/modules/methodology/`)

Modèle, recherche, règles et validation **purs** ; services `methodology-service` (fiches), `-review-` (revue, validation, publication), `-version-`, `-usage-`, `-taxonomy-`, `-template-`, `-action-` (tâche, risque, décision), `-recommendation-` ; préférences locales `methodology-prefs`. Assemblage : `src/composition/methodology.js`.

## Recherche

Plein texte pondéré (titre, code, mots-clés, étiquettes, objectifs, références, description, étapes, contenu) avec **ET**, **OU**, exclusion (`-mot`) et expressions entre guillemets ; filtres par phase, catégorie, type, maturité, rôle, livrable, outil, norme, langue, statut ; tri par pertinence, titre, date, popularité, catégorie ; suggestions ; pagination progressive. Favoris, fiches récentes, historique de recherche, filtres enregistrés et compteurs de consultation sont **locaux au poste** (IndexedDB) : une lecture n'écrit jamais dans OneDrive.

## Recommandations

Les règles (`methodology-rules.js`, modifiables) désignent les fiches **publiées** à proposer selon la phase du projet (correspondance éditable), la priorité et la santé du projet, les risques ouverts, les décisions en attente, la clôture et les documents attendus manquants. Chaque recommandation affiche ses **raisons**. Le projet n'ayant pas de « type », la phase en tient lieu.

## Créations depuis une fiche

Tâche (fiche ou étape), risque, décision et document (depuis un modèle) passent par les services de l'objet cible (droits et validation propres). Chaque création incrémente le compteur de la fiche et enregistre un lien vers l'objet. Un document généré est écrit par `file-store.writeAttachment` (jamais d'écrasement) puis enregistré en brouillon dans la bibliothèque du projet ; en cas d'échec d'écriture, aucune fiche n'est créée.

## Import et export

L'export contient le contenu des fiches, la taxonomie et les modèles (ni journal, ni commentaires, ni verrous, ni statistiques, ni versions). L'import (Administrateur) contrôle d'abord (`dryRun`), crée **toujours des brouillons** avec de nouveaux identifiants et codes renumérotés si besoin, et refuse une clé `__proto__`.

## Écrans

`/methodes` (bibliothèque), `/methodes/recherche`, `/methodes/:id` (fiche : contenu, informations, modèles, revue et validation, versions, utilisation, commentaires), `/methodes/nouvelle` et `/methodes/:id/modifier`, `/methodes/recommandations`, `/methodes/tableau-de-bord`, `/methodes/modeles`, `/parametres/methodes` (taxonomie, correspondances, règles, réglages, import et export) et l'onglet **Méthodes** de la fiche projet. Le contenu long est un tableau de **blocs JSON** (paragraphe, titre, liste, remarque) rendu en nœuds texte : aucun HTML saisi ni interprété.
