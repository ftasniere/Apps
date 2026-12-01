# ProjetFlow

## Objectif

Application HTML de gestion de projets et de portefeuille (inspirée PMBOK / PRINCE2), **sans serveur applicatif**. Les données sont des fichiers JSON dans un dossier OneDrive, strictement séparés du code. IndexedDB ne contient que la configuration locale, la session, les brouillons et la référence du répertoire OneDrive. Trois rôles : Utilisateur (défaut), Gestionnaire, Administrateur.

Le répertoire du projet est `projetflow/` (sous-dossier du dépôt `Apps`) : lancer les commandes depuis ce dossier.

## Architecture

Dépendances vers le bas uniquement : `ui` → `modules` → `core` → `data` → `onedrive` ; `security` est transverse. `src/app.js` assemble l'application, `src/main.js` est le point d'entrée.

| Dossier                   | Responsabilité                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/ui/pages`            | Pages (liste, fiche, formulaire, tableau de bord) ; `src/ui/components` : composants réutilisables                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/composition`         | Racine de composition : assemble dépôts et services (seul endroit hors `data/` qui importe les dépôts)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/ui/components`       | Composants UI réutilisables (fonctions retournant du DOM)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/ui/layouts`, `icons` | Coquille applicative ; bibliothèque d'icônes SVG inline                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/modules`             | Modules métier : `projects/` (service, validator, filtres, indicateurs, export), `governance/` (matrice de risques, risques, décisions, changements, comités, alertes : règles **pures** + services), `settings/` (configuration, champs personnalisés, formules, workflows, modèles, notifications), `portfolio/` (consolidation, priorisation, filtres) et `reports/` (rapports, exports CSV/JSON/PDF) et `planning/` (calendrier ouvré, dépendances, CPM, planification, baseline, Kanban : fonctions **pures**, plus `task-service`) |
| `src/core`                | Routeur (hash), store, notifications, erreurs, profils                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/data/schemas`        | Schémas JSON versionnés                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/data/migrations`     | Migrations de schéma                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/data/repositories`   | Accès aux données métier, uniquement via `file-store.js`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/onedrive`            | Dossier OneDrive synchronisé (File System Access API) ; `file-store.js` = **seule** couche de lecture/écriture                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/security`            | Authentification et contrôle d'accès                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `tests/`                  | `unit`, `integration`, `e2e`, `helpers`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

`ui`, `modules` et `core` ne peuvent pas importer `onedrive/` ni `data/repositories/` ; `modules` ne rend aucune interface (pas d'import de `ui/` ni de `core/dom.js` : **les vues vivent dans `src/ui/pages`**) ; `core`, `security`, `data` et `onedrive` ne dépendent pas de `ui/` (règles ESLint + `tests/unit/quality/layering.test.js`). Thème : jetons dans `assets/css/tokens.css`.

## Commandes

À exécuter depuis `projetflow/` :

- `npm run dev` : serveur statique local (`scripts/dev-server.js`, 127.0.0.1 seulement, sert `index.html`, `src/`, `assets/`) sur http://127.0.0.1:5173/index.html (développement uniquement).
- `npm test` : unitaires + intégration. Séparément : `npm run test:unit`, `npm run test:integration`.
- `npm run test:e2e` : build puis Playwright sur `dist/projetflow.html` ; les tests OneDrive servent le build en `http://127.0.0.1` (OPFS est interdit en `file://`, voir `tests/e2e/helpers.js`). Avec le Chromium préinstallé, définir `PLAYWRIGHT_CHROMIUM_PATH` vers son exécutable. Parcours : `smoke.spec.js` (modules), `journeys.spec.js` (rôles, hors ligne, conflit), `responsive.spec.js` (360 px).
- `npm run lint` ; `npm run format` (écrit) ; `npm run format:check` (vérifie).
- `npm run build` : produit `dist/projetflow.html`, fichier unique ouvrable en `file://` (les modules ES externes y sont bloqués par CORS ; ne pas tester l'app source en `file://`).

## Conventions de code

- Planning : les modifications du planning sont des **transactions** (`task-repository.transact`) : modification, contrôle des dépendances (cycles), recalcul des dates, une seule écriture. Détails : `docs/planning.md`.
- Gouvernance : criticité = probabilité × impact, niveaux et seuil d'alerte **configurables** (`settings.json › governance`, `risk-matrix.js`) ; décision approuvée/rejetée **immuable** (nouvelle version chaînée) ; demande de changement évaluée avant décision ; action = responsable + échéance obligatoires ; alertes calculées à la volée, acquittements partagés (`decisions.json › alertAcks`) liés à l'empreinte de l'alerte. Détails : `docs/governance.md`.
- Documentation projet : un enregistrement **par document** dans `documents.json` avec `versions[]` (instantanés de métadonnées) ; seul un **brouillon** est modifiable ; publication après validation (dérogation paramétrable + motif) ; signature simple = empreinte SHA-256 ; verrou = bail ; modèles à **variables fermées** (`document-template-engine.js`, aucune expression), génération HTML/Markdown/DOCX écrite par `file-store.writeAttachment` (jamais d'écrasement) ; favoris, récents et journal de consultation **locaux** (IndexedDB) ; confidentialité = règle d'interface et de service, pas une barrière. Détails : `docs/documents.md`.
- Paramétrage : toute modification de configuration (`settings.json`, schéma v2) passe par un service de `modules/settings/` : droit → validation → **aperçu** (`{ dryRun: true }`) → une écriture qui conserve d'abord la version précédente (20 max, restaurable) → audit avec avant/après. Champs personnalisés : jamais supprimés, archivés (`customfield.*`) ; leurs valeurs sont validées par `custom-field-rules.js` via `customFields.prepare` ; formules = langage restreint sans `eval` (`formula.js`). Cycle de vie des projets : brouillon → validation → activation (`workflow-service.js`), sans cycle actif les statuts restent libres. Migrations : `data/migrations/` (en mémoire à la lecture, réécriture à la première écriture). Détails : `docs/settings.md`.
- Portefeuille : les agrégats sont **calculés** à partir des projets visibles du profil (`portfolio-kpis.js`), jamais stockés ni copiés ; un rattachement est un enregistrement séparé (`portfolio.json › portfolioEntries`), `projects.json` n'est pas modifié. Rapports = documents structurés `{ kpis, tables, charts }` consommés par l'écran et les exports ; PDF écrit par `pdf-writer.js` (sans dépendance) ; chaque export est journalisé (`report.export`). Graphiques SVG : titre, description, tableau équivalent, flèches au clavier. Détails : `docs/portfolio.md`.
- Dates du planning en **jours ouvrés** (`planning/calendar.js`, jours d'époque UTC) ; ne jamais manipuler de `Date` locale dans les algorithmes.
- Un nœud DOM ne peut avoir qu'un seul parent : ne pas réutiliser le même élément dans deux conteneurs (utiliser une fabrique) ; utiliser `replace(parent, …)` (`core/dom.js`) plutôt que `replaceChildren(null)` qui affiche « null ».
- Un module métier expose un **service** : l'UI ne passe que par lui ; le service vérifie le droit (`auth.assertCan(permission, ressource)`), valide, écrit via un **dépôt** (`data/repositories`), puis journalise (`audit.record`). Les actions `project.*`, `resource.*`, `customfield.*`, `risk.*`, `decision.*`, `change.*`, `meeting.*`, `alert.*`… (cf. `forwardToSharedAudit`) sont aussi recopiées dans `audit.json`.
- JavaScript ES modules, sans framework. **Une seule dépendance d'exécution : PptxGenJS** (génération PowerPoint, chargée à la demande, embarquée par esbuild ; `image-size` forcé à une version corrigée par `overrides`) ; toute autre dépendance d'exécution exige une décision explicite.
- DOM créé avec `h()` (`src/core/dom.js`) ; jamais d'`innerHTML` avec du contenu non statique.
- Messages d'interface en **français** ; code, identifiants et commentaires techniques en anglais.
- Icônes : SVG inline via `icon(name, { title? })` ; ajouter toute nouvelle icône dans `src/ui/icons/icons.js` avec son test.
- Pas de style en dur dans les composants : variables CSS de `tokens.css`.
- Aucune donnée métier codée en dur dans les sources : les **données** (projets, tâches, risques, comptes…) ne sont jamais dans le code. Les **vocabulaires de référence** du modèle (statuts, priorités, phases, santé, visibilités de projet) sont des énumérations versionnées avec les schémas ; tout ce qui est paramétrable (cycle de vie, échelles et seuils de risques, colonnes du Kanban, seuils d'alerte, listes de valeurs, champs personnalisés) vit dans la configuration, le code ne fournissant que des valeurs par défaut.

## Documentation projet (module `documents`)

Métadonnées, références, versions, revues et modèles uniquement : **les fichiers restent dans OneDrive, SharePoint ou Teams**. Données : `documents.json` (schéma v2 : `documents`, `templates`, `documentSettings`). Un enregistrement par document, `versions[]` = instantanés de métadonnées (jamais écrasés : une restauration crée une nouvelle version). Services dans `modules/documents/` (modèle et recherche **purs**, `document-service`, `-version-`, `-review-`, `-link-`), assemblés par `composition/documents.js`. Règles : un document publié ne se modifie pas (nouvelle version avec motif) ; publication après validation sauf dérogation paramétrable (avec motif) ; suppression **logique** réservée à l'Administrateur ; expiré ⇒ affiché obsolète (statut stocké inchangé) ; confidentialité = règle d'interface et de service, **pas** une barrière (le dossier reste lisible) ; journal de consultation **local** au poste (jamais d'écriture OneDrive pour une lecture). Personne ↔ compte : `resources.accountLogin` (Administrateur, `linkResourceAccount`) ; sans lien, les notifications se replient sur les rôles. Toute propriété écrite est déclarée dans `documents.schema.json` (test de cohérence).

## Communication projet (module `communication`)

Planifier, produire, valider, diffuser et tracer la communication. **Aucun envoi réel** (pas de serveur) : la diffusion est **préparée** (`prepareDelivery` : lien `mailto:`, texte à copier) puis **enregistrée après confirmation explicite** (`send({ confirm: true })`) ; le webhook est refusé (adresse = secret). Cinq fichiers en v1 : `communication.json`, `stakeholders.json`, `meetings.json`, `communication-plan.json`, `comm-notifications.json` (domaine `notifications`, distinct de `settings.json › notifications`). Services dans `modules/communication/` (modèle **pur** : cycle de vie, matrice, couverture, récurrence calculée, empreinte), assemblés par `composition/communication.js`. Règles : `sent` atteignable seulement depuis « validé » ou « programmé » ; la validation porte sur une **empreinte** du contenu (modifier annule la validation) ; l'auteur ne valide pas lui-même (Administrateur avec motif) ; suppression **logique** des parties prenantes ; action de réunion = responsable + échéance ; notifications évaluées à l'ouverture du centre (pas de tâche planifiée), « lue » = local au poste ; un nom de fichier de données n'est jamais pris pour une copie de conflit. Les modèles de message réutilisent le moteur de modèles des documents avec un **vocabulaire fermé** (`vocabularyOf`). Détails : `docs/communication.md`.

## Météo projet et présentations (module `weather`)

Évaluation périodique d'un projet par **dimension** (9) avec statut global ; **ne modifie jamais** les données du projet. Trois fichiers en v1 : `project-weather.json`, `presentation-templates.json`, `presentation-generation.json`. Services dans `modules/weather/` (modèle, règles, indicateurs **purs**) et `modules/reports/` (`pptx-deck.js` : vocabulaire fermé, modèle standard de 10 diapositives, validation, **représentation intermédiaire** des diapositives partagée par l'aperçu SVG et PptxGenJS ; `pptx-service.js` : PptxGenJS ; `pptx-template-service.js` ; `pptx-export-service.js`), assemblés par `composition/weather.js`. Règles : statut proposé **calculé** sur les données réelles (seuils réglables, valeurs par défaut en code) ; statut non vert **et** écart avec le calcul **justifiés** ; statut global = un rouge ⇒ rouge, un orange ⇒ orange (réglable), dérogation justifiée ; météo validée **figée** ; une météo par projet et période. Génération **entièrement dans le navigateur** (CSP `connect-src 'none'`, images `data:` PNG/JPEG seulement, jamais d'URL) ; livraison par téléchargement et/ou `file-store.writeAttachment` dans `presentations/<code projet>/` (jamais d'écrasement) ; chaque génération est journalisée. Un statut est toujours affiché avec une **forme et un libellé**. `npm run dev` ne charge pas PptxGenJS. Détails : `docs/weather.md`.

## Boîte à outils méthodologique (module `methodology`)

Base de **fiches de méthode** avec circuit éditorial (brouillon → revue → validation → publication), recommandations contextuelles et créations depuis une fiche. Trois fichiers en v1 : `methodology.json`, `methodology-taxonomy.json`, `methodology-templates.json`. Services dans `modules/methodology/` (modèle, recherche, règles, validation **purs** ; services fiches, revue, versions, usage, taxonomie, modèles, actions, recommandations), assemblés par `composition/methodology.js`. Règles : seul un **brouillon** est modifiable (nouvelle version avec motif pour le reste, rien n'est écrasé) ; les Utilisateurs ne voient que les fiches publiées ou obsolètes ; droits **restreignables seulement** (jamais élargis, l'Administrateur garde chaque droit) ; suppression **logique** réservée à l'Administrateur ; code de taxonomie utilisé jamais supprimé (désactivé) ; contenu long = blocs JSON rendus en texte (jamais de HTML) ; import = brouillons uniquement ; consultations, favoris, historique de recherche et filtres enregistrés **locaux** (IndexedDB) ; création tâche/risque/décision/document par les services de l'objet cible puis compteur d'usage. Aucune fiche n'est fournie par défaut. Détails : `docs/methodology.md`.

## Intégration des modules

Navigation (menu groupé, fil d'Ariane), recherche globale, notifications unifiées, liens entre objets et tableaux de bord communs. **Aucune donnée dupliquée ni stockée** : liens = références par identifiant (`modules/links/`), recherche = texte normalisé mis en cache **par enregistrement lu** (jamais d'index stocké, toujours à jour), notifications et tableaux de bord = calculés à la lecture (« lu », catégories masquées et journal `notification.important` **locaux** au poste). Assemblage : `composition/integration.js` (sources lecture seule + paramètre `enabled` : un module désactivé disparaît de tout sans fausse alerte). Moteurs génériques dans `core/` (`global-search.js`, `notification-center.js`, `navigation.js`) ; routeur : `ctx.query` (`?focus=type:id` met l'objet en évidence via `focus-highlight.js`, cartes marquées `data-entity`). Un lien de document avec le type `meeting` peut désigner un comité de pilotage : l'identifiant tranche. Détails : `docs/integration.md`.

## Règles de données JSON

- **Toute lecture/écriture des données passe par `src/onedrive/file-store.js`** (via `data/repositories/base-repository.js` pour les modules métier), jamais directement. Seul `onedrive/fs-client.js` appelle l'API de fichiers du navigateur.
- OneDrive = dossier **synchronisé localement**, accédé par File System Access (Edge/Chrome uniquement) : ni Microsoft Graph, ni MSAL, ni jeton. Limites et choix : `docs/onedrive.md`.
- Chaque fichier JSON porte un champ de version de schéma ; chaque schéma est dans `src/data/schemas` et décrit **toutes** les propriétés réellement écrites (`tests/integration/quality/schema-consistency.test.js` fabrique de vrais objets et échoue sur toute propriété non déclarée : compléter le schéma en même temps que le code).
- Toute modification de schéma exige une **migration versionnée** dans `src/data/migrations` (avec test).
- Les écritures concurrentes ne doivent jamais écraser silencieusement : contrôle de version (ETag) et détection de conflit, résolution explicite par l'utilisateur.
- Les données restent utilisables hors connexion : brouillons en IndexedDB, resynchronisation ensuite.

## Qualité (audit)

Rapport et corrections : `docs/quality-audit.md` ; cas limites : `docs/edge-cases.md`.

- **CSP** : générée au build par empreintes (`scripts/build-lib.js`) ; ne jamais ajouter de script ou de style en ligne non couvert, ni `connect-src` : l'application n'a aucun accès réseau.
- Les fichiers JSON du dossier sont des entrées **non fiables** : analyse par `core/safe-json.js` (clé `__proto__` refusée ; `constructor` et `prototype` sont refusés comme clés de champs personnalisés par la validation) ; identité visuelle et droits revalidés à la lecture (`resolveOrg`), saisies validées sur `mergeOrg`.
- Tout lien venant des données passe par `core/safe-link.js` (`safeHref`) à l'affichage, pas seulement à la saisie.
- Un fichier de données est validé en forme (`assertShape`) **avant** migration ; un fichier illisible n'est jamais réécrit (dernière copie saine en lecture, écriture en file).
- L'état de synchronisation ne repasse à « À jour » que sans écriture en attente : une lecture réussie n'efface pas « hors ligne » tant qu'une écriture **en attente** existe (une entrée en conflit n'en est pas une).
- Une action de l'interface n'attend jamais de retry (`fileStore.withAttempts(1, …)`) : un fichier verrouillé ou hors ligne met l'écriture en file immédiatement, la reprise se fait en arrière-plan (`retryDelaysMs`, 1 s / 3 s / 10 s).
- Une valeur invalide lue dans un fichier (marque, droits) est remplacée par le défaut **et signalée** (`inspectOrg` : bandeau dans Paramétrage, journal local `config.org.ignored`) ; jamais en silence.
- Un changement de profil (connexion, déconnexion, expiration) ne produit pas de message « Accès refusé » : seule une navigation volontaire vers une page interdite en produit un.
- Marque personnalisée : variables `--brand-*` (thème clair uniquement) ; les jetons du thème sombre ne sont jamais surchargés. Bordure de champ : `--color-input-border` (≥ 3 : 1).
- Mise en page : une grille ne doit jamais être élargie par son contenu (`min-width: 0`, `minmax(0, 1fr)`) ; test e2e à 360 px.
- Budgets de performance (médiane de 3 mesures, placés entre le pire cas sain et la valeur d'avant correction) et balayage d'accessibilité sont des tests permanents (`tests/integration/quality/`).

## Sécurité

> Revue de sécurité : `docs/security-review.md` (vulnérabilités, correctifs, recommandations OneDrive). Les rôles ne protègent **pas** les données : seul le partage du dossier OneDrive le fait.

- Identifiants et mots de passe : jamais stockés en clair (PBKDF2 salé, `src/security/crypto.js`). Détails et limites : `docs/security.md`.
- Permissions : matrice figée dans `src/security/permissions.js` ; toute nouvelle action sensible y est déclarée et vérifiée par `assertCan` dans la couche service, pas seulement masquée dans l'UI.
- `src/security/account-store.js` (comptes en IndexedDB) est **provisoire** jusqu'à `file-store.js`.
- Aucun jeton n'existe dans l'architecture actuelle (accès par permission du navigateur) ; si une authentification Microsoft était réintroduite, jamais de jeton en clair ni dans le dépôt, les tests, les logs ou les messages d'erreur.
- Aucun secret dans le code ni dans Git ; `.env*`, `*.pem`, `*.key` sont ignorés.
- Les profils Gestionnaire et Administrateur exigent une authentification ; sélection du répertoire OneDrive réservée à l'Administrateur (une fois par navigateur : la référence est propre au poste).
- Les erreurs inconnues n'exposent aucun détail technique à l'utilisateur (`toUserMessage`).

## Documentation utilisateur

`docs/user-guide.md` (Utilisateurs et Gestionnaires), `docs/admin-guide.md` (Administrateurs), `docs/faq.md`, `docs/onboarding-checklist.md`. Toute procédure y décrit le comportement **réel** du code, avec ses libellés et messages exacts, et indique le profil autorisé. Changer un libellé, un message ou un droit impose de mettre à jour les guides : `tests/unit/quality/user-docs.test.js` vérifie que les messages cités existent dans le code et que les liens sont valides. Captures : espaces réservés « CAPTURE À INSÉRER », images dans `docs/images/`.

## Tests

- Dans `tests/` : `unit/` (logique, composants), `integration/` (assemblage jsdom), `e2e/` (Playwright sur le build).
- Écrire les tests avant l'implémentation ; les exécuter avant toute validation ou commit.
- Les tests n'utilisent ni vrais mots de passe, ni vrai dossier OneDrive (faux système de fichiers `tests/helpers/fs-mock.js`) : mots de passe générés à l'exécution (`randomPassword()`). IndexedDB simulé par `fake-indexeddb`.

## Accessibilité

Obligatoire : navigation clavier complète, focus visible, libellés ARIA (champs, boutons-icônes, régions), contrastes suffisants (clair et sombre), information jamais portée par la couleur seule. Icônes décoratives en `aria-hidden`, icônes porteuses de sens avec `title`.

## Définition de terminé

1. Tests écrits et `npm test` vert ; `npm run test:e2e` vert si l'interface change.
2. `npm run lint`, `npm run format:check` et `npm run build` sans erreur.
3. Aucune erreur console au chargement.
4. Migration + test pour tout changement de schéma.
5. Aucun secret ajouté ; `CLAUDE.md` et `docs/` à jour si l'architecture change.
6. Commit conventionnel.

## Format des commits

Conventional Commits : `type(portée optionnelle): description` à l'impératif, en minuscules. Types : `feat`, `fix`, `docs`, `test`, `refactor`, `style`, `chore`, `build`, `ci`, `perf`. Changement incompatible : `!` après le type.
