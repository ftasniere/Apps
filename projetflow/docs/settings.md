# Paramétrage

Configuration de l'application **sans développement** : tout est stocké en JSON (`settings.json`, schéma v2) et appliqué dynamiquement. Services dans `src/modules/settings/`, règles **pures** testées à part, dépôts dans `src/data/repositories/`, interface dans `src/ui/pages/` (`settings`, `custom-fields`, `workflows`, `templates`).

## Données (`settings.json`, `src/data/schemas/settings.schema.json`)

| Collection                            | Contenu                                                                                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orgSettings`                         | Un enregistrement `org` : nom, logo (image intégrée ≤ 256 Ko), couleurs, langue, fuseau, devise, format de date, jours ouvrés, droits limités du Gestionnaire (`managerRights`)  |
| `modules`                             | États des modules désactivables (`planning`, `governance`) ; le noyau (`projects`, `settings`) est toujours actif                                                                |
| `thresholds`                          | Seuils d'alerte : budget (avertissement / critique en %), planning (retard toléré, échéance proche), avancement (écart toléré). La criticité des risques reste dans `governance` |
| `customFields`, `valueLists`          | Champs personnalisés (projet, tâche, risque, ressource, décision) et listes de valeurs partagées                                                                                 |
| `lifecycles`, `approvals`             | Cycles de vie (brouillon / actif / archivé) et demandes d'approbation                                                                                                            |
| `projectTemplates`                    | Modèles de projet                                                                                                                                                                |
| `notificationRules`, `notifications`  | Règles « événement → destinataires » et notifications internes                                                                                                                   |
| `settingsVersions`                    | Instantanés de la configuration (20 maximum)                                                                                                                                     |
| `holidays`, `workflows`, `governance` | Existants : jours fériés, workflow Kanban des tâches, matrice de risques                                                                                                         |

**Migration v1 → v2** (`src/data/migrations/settings-v1-to-v2.js`) : ajoute les collections et rattache les champs existants à l'entité `project`. Appliquée **en mémoire à la lecture** (idempotente, sans mutation) ; le fichier n'est réécrit en v2 qu'à la première modification. Un fichier plus récent que l'application est refusé (`E_SCHEMA_NEWER`) et jamais réécrit.

## Principes

- **Aperçu avant application** : chaque service accepte `{ dryRun: true }` et retourne `{ status: 'preview', preview }` (écarts champ par champ, par section, cycle de vie, avertissements) sans écrire ni journaliser. L'interface impose l'aperçu pour les paramètres généraux, modules, seuils, notifications, import, restauration, réinitialisation et activation d'un workflow.
- **Version précédente** : toute modification conserve d'abord l'état précédent (`settingsVersions`, 20 maximum, identiques non dupliqués). La restauration (`restorePrevious`, `restore(id)`) est elle-même une modification aperçue, journalisée et réversible. Le logo n'est pas versionné (conservé tel quel).
- **Audit** : `settings.*`, `customfield.*`, `project.transition`, `approval.*` (avec avant/après), recopiés dans `audit.json`.
- **Permissions** : écriture réservée à l'Administrateur (`settings.global.update`). Droits limités du Gestionnaire (`settings.limited` + réglage `managerRights`) : modèles de projet et listes de valeurs, **fermés par défaut**. Le réglage est lu dans le fichier partagé : la vraie barrière reste les permissions OneDrive (cf. `docs/security.md`).

## Champs personnalisés

Types : texte, nombre, date, liste déroulante (options en ligne ou liste de valeurs), oui/non, utilisateur, lien (http/https), formule. Règles : obligatoire, visible dans les listes, filtrable, exportable, **visible si** / **obligatoire si** (condition `champ opérateur valeur`, ET/OU, 3 niveaux).

- Clé, type et entité sont figés ; un champ s'**archive** (valeurs conservées et lisibles), il ne se supprime jamais.
- Un champ obligatoire ajouté ne bloque **jamais** les données existantes : lecture, listes, exports et modifications qui ne touchent pas aux champs personnalisés restent possibles ; la règle s'applique à la création et quand le formulaire enregistre ses champs personnalisés.
- Une valeur de liste retirée reste affichable et tolérée tant qu'elle n'est pas modifiée ; les valeurs d'un champ masqué par une condition ne sont pas conservées.
- **Formules** (`formula.js`) : `+ - * /`, parenthèses, références `[clé]`, `si(cond ; alors ; sinon)`, `somme`, `min`, `max`, `arrondi`. Analyseur propre, **aucun `eval` ni JavaScript** ; dépendances circulaires refusées ; référence vide → résultat vide ; division par zéro → erreur explicite. Séparateur d'arguments `;` (ou `, ` suivie d'un espace : « 1,5 » reste un nombre).
- Intégration : formulaire projet (visibilité et formules en direct), liste (colonnes `showInList`, filtres `filterable`), fiche, exports CSV/JSON (`exportable`), et services risques, décisions, tâches, ressources (`custom`).

## Cycle de vie et workflows

Statuts regroupés en étapes (recommandé : les 10 statuts actuels en 6 étapes idée → archivage). Transitions : rôles autorisés, motif obligatoire, **approbation par rôle** (si le demandeur a lui-même un rôle d'approbateur, aucune approbation n'est requise ; approbation à usage unique ; le demandeur ne décide pas de sa propre demande ; rejet motivé). Un cycle de vie est **validé avant activation** : un seul statut initial, au moins un statut final, aucun statut inaccessible, aucune impasse, rôles valides, **compatibilité avec les statuts des projets existants**. Sans cycle actif, les statuts restent libres (comportement historique). Le workflow Kanban des tâches reste dans « Réglages du planning ».

## Notifications

Internes à l'application (pas d'e-mail : pas de serveur). Événements : approbation demandée / décidée, changement de statut, modèle appliqué, alerte critique. Règles réglables par l'Administrateur ; une notification n'interrompt jamais l'action qui la produit.

## Modèles de projet

Phases, tâches (durées en jours ouvrés, dépendances FS/SS/FF/SF), jalons, risques, documents, valeurs par défaut du projet. Validation (clés uniques, références, cycles, cotation dans l'échelle des risques), **aperçu** de l'application, création d'un projet depuis un modèle ou application à un projet existant. L'application passe par les services métier (droits et validations habituels) ; modules désactivés ignorés avec avertissement. **Limite** : l'application écrit plusieurs fichiers (tâches, risques, documents) : elle est pré-validée en entier mais, en cas d'échec en cours de route, les éléments déjà créés restent (listés dans l'erreur).

## Import / export / réinitialisation

- Export : uniquement la configuration (jamais projets, comptes, journaux), avec version et empreinte.
- Import : format, version, empreinte et sections contrôlés ; intégrité référentielle vérifiée ; aperçu des écarts ; version actuelle conservée ; les champs personnalisés s'ajoutent ou se mettent à jour par clé (jamais supprimés).
- Réinitialisation : sections choisies, confirmation exacte (« RÉINITIALISER »), aperçu, instantané préalable ; aucune donnée de projet supprimée, champs archivés.

## Application à l'interface

Nom, logo et couleurs (contraste du blanc sur la couleur principale ≥ 4,5 : 1 exigé), format de date et fuseau d'affichage, modules actifs (menu et routes), jours ouvrés (calendrier du planning), seuils d'alerte (centre d'alertes).

## Limites connues

- Langue : français seul pour l'instant (le réglage est prêt pour d'autres langues).
- Le fuseau horaire sert à l'affichage des horodatages ; les dates de planning restent des dates calendaires.
- Les droits limités du Gestionnaire sont contrôlés côté application (réglage partagé) : la protection réelle reste celle de OneDrive.
