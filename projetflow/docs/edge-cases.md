# Cas limites et comportements attendus

Chaque ligne indique le comportement **voulu** et le test qui le garantit. Contexte : données = fichiers JSON dans un dossier OneDrive synchronisé ; IndexedDB = configuration locale, session, file d'écritures et dernière copie saine.

## Synchronisation et fichiers

| Cas                                                                | Comportement                                                                                                                                                                                                               | Test                                                                                    |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Dossier verrouillé ou hors ligne à l'écriture                      | **Mise en file immédiate** (IndexedDB, sans attendre de nouvelles tentatives) ; état « Hors ligne · n en attente » ; reprise automatique en arrière-plan (1 s, 3 s, 10 s) puis à chaque contrôle (30 s) ; rien n'est perdu | `integration/onedrive`, E2E `journeys.spec.js`                                          |
| Lecture réussie d'un autre fichier pendant qu'une écriture attend  | L'état « hors ligne / autorisation requise » est conservé (jamais « À jour » avec des données en attente) — M10                                                                                                            | `robustness` (M10)                                                                      |
| Reprise de connexion                                               | La file est rejouée (événement `online`, bouton « Synchroniser maintenant », interrogation toutes les 30 s)                                                                                                                | E2E `journeys.spec.js`                                                                  |
| Même champ modifié sur deux postes                                 | Fusion à trois voies ; en cas de recoupement : **conflit**, jamais d'écrasement silencieux ; choix explicite par différence ; version écartée archivée                                                                     | `integration/onedrive`, E2E                                                             |
| Modifications qui ne se recoupent pas                              | Fusion automatique                                                                                                                                                                                                         | `unit/onedrive`                                                                         |
| Fichier tronqué (synchronisation partielle)                        | Dernière copie saine affichée, état « erreur » nommant le fichier ; écriture mise en attente ; le fichier illisible n'est **jamais réécrit** ; reprise automatique quand il redevient valide                               | `robustness` (M2)                                                                       |
| Fichier invalide sans copie locale (premier accès)                 | Erreur explicite « Le fichier « X » est illisible ou invalide : il n'a pas été modifié. »                                                                                                                                  | `robustness` (M3)                                                                       |
| Collection de mauvais type (`projects: "oups"`, élément nul)       | Refusée avant toute migration (`assertShape`) ; les migrations ne remplacent jamais une valeur invalide par une valeur vide                                                                                                | `envelope-shape`                                                                        |
| Fichier plus récent que l'application (`schemaVersion` supérieure) | `E_SCHEMA_NEWER` : lecture refusée, aucune réécriture                                                                                                                                                                      | `unit/quality/schemas`                                                                  |
| Fichier plus ancien                                                | Migré **en mémoire** à la lecture, réécrit à la première écriture                                                                                                                                                          | `unit/settings/migration`, `unit/portfolio/portfolio-migration`, `unit/quality/schemas` |
| Permission du dossier retirée                                      | État « Autorisation requise », écritures en file, fenêtre de consentement                                                                                                                                                  | `integration/onedrive`                                                                  |
| Dossier en lecture seule                                           | État « Lecture seule » ; l'écriture refusée est retirée de la file (pas de rejeu infini)                                                                                                                                   | `unit/onedrive`                                                                         |
| Indicateurs d'un fichier illisible                                 | Calculés sur la dernière copie saine ; sans copie : l'erreur est propagée (aucune valeur fausse) ; la fiche projet affiche « Données indisponibles »                                                                       | `robustness` (M4)                                                                       |

## Sécurité

| Cas                                                         | Comportement                                                                                                             | Test                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Lien `javascript:` dans un fichier modifié hors application | Affiché en texte (« lien non autorisé »), jamais cliquable ; refusé à la saisie                                          | `unsafe-link`, `safe-link`              |
| Politique de sécurité du contenu                            | `default-src 'none'`, scripts et styles par empreinte SHA-256, `connect-src 'none'`                                      | `csp`                                   |
| Action sensible par un profil insuffisant                   | Refusée par le **service** (`assertCan`), pas seulement masquée ; page refusée : « Accès refusé… » et retour à l'accueil | E2E `journeys.spec.js`, `unit/security` |
| Mot de passe temporaire                                     | Affiché une seule fois, jamais stocké en clair ; changement obligatoire à la première connexion                          | `integration/security`                  |
| Jeton Microsoft                                             | N'existe pas (accès par permission du navigateur)                                                                        | —                                       |

## Volumétrie (budgets de non-régression)

Mesurés en Node sur faux système de fichiers (`integration/quality/performance`) : action avec journal de 5 000 entrées ≤ 200 ms, 20 000 ≤ 900 ms (médiane de 3 mesures ; 437 ms au repos, jusqu'à 680 ms sous charge, 1 159 ms avant correction) ; consolidation du portefeuille ≤ 400 ms ; planification de 3 000 tâches ≤ 400 ms ; lecture d'un fichier de 5 Mo ≤ 200 ms. Le journal d'audit croît sans rotation (choix validé) : la taille du fichier `audit.json` est à surveiller.

## Accessibilité et affichage

| Cas                                        | Comportement                                                                                                                                                                        | Test                     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Écran de 360 px                            | Aucun défilement horizontal de la page ; les onglets défilent dans leur liste                                                                                                       | E2E `responsive.spec.js` |
| Couleur de marque personnalisée            | Appliquée au **thème clair seulement** (contraste contrôlé à la saisie) ; le thème sombre garde ses jetons                                                                          | `contrast`, `branding`   |
| Bordure des champs                         | ≥ 3 : 1 sur la surface et le fond, en clair et en sombre (WCAG 1.4.11)                                                                                                              | `contrast`               |
| Contrôles, titres, tableaux, repères, ARIA | Balayage de 74 routes (dont 12 du module Documents, 16 du module Communication et 11 du module Météo), 0 violation ; sauts de titre h1 → h3 plafonnés à 7 (anomalie mineure connue) | `accessibility`          |

## Sauvegardes et restauration

**Documenté seulement** (pas de fonctionnalité de sauvegarde, choix validé) :

- Les données sont des fichiers JSON ordinaires : OneDrive conserve l'**historique des versions** de chaque fichier (restauration depuis OneDrive, interface web ou explorateur), et la corbeille OneDrive récupère un fichier supprimé.
- Une copie manuelle du dossier de données suffit à sauvegarder l'ensemble ; la restauration consiste à remettre les fichiers puis à recharger l'application (les migrations s'appliquent à la lecture).
- La **configuration** (`settings.json`) conserve en plus ses 20 dernières versions, restaurables depuis l'application.
- Après une restauration d'un fichier plus ancien, les postes qui ont encore des écritures en file peuvent produire un conflit : il se résout explicitement.
- Non couvert : sauvegarde automatique planifiée, export/import global depuis l'application.

## Documents

| Cas                                                              | Comportement                                                                                                                                   | Test                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Modification d'un document publié                                | Refusée ; **Nouvelle version** (motif obligatoire) repasse en brouillon et conserve l'instantané publié                                        | `integration/documents/versions`                  |
| Deux personnes éditent le même brouillon                         | Verrou (bail de 30 minutes) : la seconde est refusée avec le nom du détenteur ; un verrou expiré se reprend                                    | `integration/documents/versions`                  |
| Publication sans validation                                      | Refusée ; avec la dérogation de l'Administrateur, motif obligatoire et journalisé                                                              | `integration/documents/review-publication`        |
| Date d'expiration dépassée                                       | Affiché obsolète ; le statut stocké n'est pas réécrit                                                                                          | `unit/documents/model`                            |
| Suppression d'un document                                        | Logique : l'historique est conservé, visible des seuls Administrateurs                                                                         | `integration/documents/crud`                      |
| Génération : fichier du même nom déjà présent                    | Jamais d'écrasement : suffixe `-2`, `-3`… ; si l'écriture échoue, aucune fiche n'est créée                                                     | `integration/documents/templates`                 |
| Titre de risque contenant du HTML dans un modèle                 | Traité comme du texte (échappé en HTML et en DOCX) ; aucune expression de modèle n'est évaluée                                                 | `integration/documents/templates`                 |
| Dossier de données en lecture seule, hors ligne, fichier tronqué | Mêmes états que les autres modules (file durable, copie saine, lecture seule) ; jamais de réécriture d'un fichier illisible                    | `integration/documents/resilience`                |
| Document confidentiel                                            | Invisible hors personnes autorisées dans l'application ; **n'est pas une barrière** : `documents.json` reste lisible par qui accède au dossier | `integration/documents/crud`, `docs/documents.md` |

## Communication

| Cas                                                                            | Comportement                                                                                                                           | Test                                          |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Diffusion sans validation, sans confirmation, ou depuis un brouillon           | Refusée ; rien n'est enregistré                                                                                                        | `integration/communication/communications`    |
| Message modifié après validation (service ou fichier édité à la main)          | Par le service : validation annulée, retour en brouillon. Dans le fichier : l'empreinte ne correspond plus, la diffusion est refusée   | `integration/communication/communications`    |
| Auteur qui valide sa propre communication                                      | Refusé ; un Administrateur le peut avec un motif journalisé                                                                            | `integration/communication/communications`    |
| Validateur lié à un compte                                                     | Seul ce compte (ou un Administrateur) décide                                                                                           | `integration/communication/communications`    |
| Diffusion « réussie »                                                          | Enregistrée comme **simulée** : lien de messagerie ou texte à copier, aucun envoi ; archivage possible, plus aucune modification       | `integration/communication/communications`    |
| Récurrence mensuelle le 31                                                     | Dernier jour de chaque mois (28 février, 30 avril…), jamais reportée au mois suivant                                                   | `unit/communication/model`                    |
| Recherche de plusieurs mots                                                    | Tous les mots doivent figurer, dans n'importe quel ordre, sans accent ni casse                                                         | `integration/communication/communications`    |
| Fichier `communication-plan.json` à côté de `communication.json`               | Jamais pris pour une copie de conflit OneDrive                                                                                         | `unit/onedrive/file-store`                    |
| Partie prenante supprimée                                                      | Suppression logique avec motif ; fiche, interactions et communications déjà envoyées conservées                                        | `integration/communication/stakeholders-plan` |
| Fiche partie prenante « confidentielle »                                       | Masquée aux Utilisateurs (règle d'interface et de service) ; **pas une barrière** : le fichier reste lisible par qui accède au dossier | `integration/communication/stakeholders-plan` |
| Réunion sans animateur, sans ordre du jour ou action sans responsable/échéance | Refusée avec un message par champ ; une réunion annulée n'est plus modifiable                                                          | `integration/communication/meetings`          |
| Titre de réunion ou message contenant du HTML                                  | Affiché comme texte ; aucune balise, aucun script interprété                                                                           | `integration/communication/ui`                |
| Notification déjà produite                                                     | Dédupliquée par empreinte et par fenêtre de fréquence ; règle désactivée : aucune notification                                         | `integration/communication/notifications`     |
| Canal webhook                                                                  | Refusé (une adresse de webhook est un secret) ; e-mail et Teams : « à envoyer » jusqu'à confirmation                                   | `integration/communication/notifications`     |
| Dossier en lecture seule, hors ligne, verrouillé, tronqué, conflit             | Mêmes états que les autres modules ; une diffusion n'est jamais enregistrée à moitié                                                   | `integration/communication/resilience`        |

## Météo et PowerPoint

| Cas                                                                      | Comportement                                                                                                                      | Test                                                     |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Statut non vert sans justification, ou écart avec le calcul non justifié | Refus avec un message par dimension ; rien n'est écrit                                                                            | `integration/weather/weather`                            |
| Dérogation du statut global                                              | Justification obligatoire, journalisée (`weather.override`) ; sans effet si identique au calcul                                   | `integration/weather/weather`                            |
| Deux météos pour la même période d'un projet                             | Refusé ; la période est unique par projet                                                                                         | `integration/weather/weather`                            |
| Météo validée                                                            | Figée avec ses indicateurs : ni modification, ni actualisation, ni seconde validation                                             | `integration/weather/weather`                            |
| Données du projet absentes (budget nul, aucun jalon, module désactivé)   | Indicateurs neutres (jamais de NaN) ; budget nul : pas de pourcentage ; dimension non évaluable : vert, à compléter à la main     | `unit/weather/rules`                                     |
| Première météo, ou période précédente sans validation                    | Tendance « stable » ; comparaison indiquée comme indisponible                                                                     | `unit/weather/rules`                                     |
| Génération sans aucune donnée optionnelle                                | Fonctionne : sections vides masquées, au moins la garde, la météo globale, les dimensions et les indicateurs                      | `unit/weather/deck`, `integration/weather/presentations` |
| Aucune section sélectionnée                                              | Refus explicite (« Aucune diapositive à générer »)                                                                                | `integration/weather/presentations`                      |
| Tableau de plus de 12 lignes                                             | Tronqué avec « … et N autre(s) »                                                                                                  | `unit/weather/deck`                                      |
| Enregistrement OneDrive d'un fichier de même nom                         | Jamais d'écrasement : suffixe `-2`, `-3`… ; mode « les deux » : téléchargement conservé si l'enregistrement échoue, échec signalé | `integration/weather/presentations`                      |
| Bibliothèque PowerPoint indisponible (mode développement)                | Message clair, échec journalisé, rien téléchargé                                                                                  | `integration/weather/presentations`                      |
| Lien `javascript:`, image distante ou SVG dans un modèle                 | Refusés à l'enregistrement du modèle ; seules des images `data:` PNG/JPEG sont embarquées                                         | `unit/weather/deck`                                      |
| Texte contenant du HTML ou un script dans un titre, un risque ou un bloc | Écrit comme texte dans le fichier ; jamais interprété                                                                             | `unit/weather/deck`                                      |
| Génération                                                               | Aucune écriture dans les données du projet (fichiers comparés avant et après)                                                     | `integration/weather/presentations`                      |
| Dossier en lecture seule, hors ligne, verrouillé, tronqué, conflit       | Mêmes états que les autres modules ; une météo n'est jamais validée à moitié                                                      | `integration/weather/resilience`                         |

## Boîte à outils méthodologique (ajout)

| Cas                                                                             | Comportement                                                                          |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Fiche modifiée par deux postes                                                  | Conflit explicite (jamais d'écrasement silencieux) ; verrou d'édition à durée limitée |
| Fichier `methodology.json` tronqué ou illisible                                 | Dernière copie saine affichée, fichier jamais réécrit                                 |
| Code de taxonomie utilisé par une fiche                                         | Suppression refusée, désactivation possible ; la fiche reste valide                   |
| Import contenant `__proto__` ou une valeur de taxonomie inconnue                | Fichier ou fiche rejetés avec le détail ; rien n'est écrit en mode contrôle           |
| Import de fiches de statut publié                                               | Toujours créées en brouillon, avec de nouveaux identifiants                           |
| Lien `javascript:` dans une fiche, un modèle ou une référence                   | Refusé à l'enregistrement et jamais cliquable à l'affichage                           |
| HTML dans le contenu d'une fiche                                                | Affiché comme texte, jamais interprété                                                |
| Création d'une tâche, d'un risque ou d'une décision refusée par le module cible | Aucune utilisation comptée                                                            |
| Document généré dont le fichier ne peut pas être écrit                          | Aucune fiche document créée                                                           |
| Projet sans phase reconnue ou sans règle active                                 | Aucune recommandation, message explicite                                              |
| 5 000 fiches                                                                    | Recherche et liste paginée sous les budgets de performance                            |

## Intégration des modules (ajout)

| Cas                                                       | Comportement                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Lien vers un objet supprimé logiquement                   | Lien conservé, objet signalé « supprimé », exclu des relations ; jamais de nouveau lien vers lui |
| Lien vers un objet inexistant (fichier modifié à la main) | Signalé « manquant » ; retiré par `repair()` pour les documents et communications                |
| Module désactivé                                          | Absent de la recherche, des notifications, des liens et des tableaux de bord, sans fausse alerte |
| Source de données illisible                               | Section ou type signalé dans « indisponible », les autres continuent                             |
| Terme de recherche contenant du HTML                      | Affiché en texte, jamais interprété ; surlignage insensible aux accents                          |
| Requête de moins de 2 caractères                          | Message explicite, aucune lecture des données                                                    |
| Lien `?focus=` vers un objet absent                       | Aucun effet (attente de 4 secondes au plus, pas de boucle)                                       |
| Notification critique ouverte plusieurs fois              | Journalisée une seule fois par empreinte, jamais si la catégorie est masquée                     |
| 20 000 objets                                             | Recherche sous budget (première recherche < 1 s, suivantes < 0,5 s)                              |
