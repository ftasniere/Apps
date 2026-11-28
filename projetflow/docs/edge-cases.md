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

| Cas                                        | Comportement                                                                                                                      | Test                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Écran de 360 px                            | Aucun défilement horizontal de la page ; les onglets défilent dans leur liste                                                     | E2E `responsive.spec.js` |
| Couleur de marque personnalisée            | Appliquée au **thème clair seulement** (contraste contrôlé à la saisie) ; le thème sombre garde ses jetons                        | `contrast`, `branding`   |
| Bordure des champs                         | ≥ 3 : 1 sur la surface et le fond, en clair et en sombre (WCAG 1.4.11)                                                            | `contrast`               |
| Contrôles, titres, tableaux, repères, ARIA | Balayage de 47 routes (dont 12 du module Documents), 0 violation ; sauts de titre h1 → h3 plafonnés à 7 (anomalie mineure connue) | `accessibility`          |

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
