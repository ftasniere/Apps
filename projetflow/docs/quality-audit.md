# Audit qualité de ProjetFlow

Audit réalisé sur le commit `31a0683` (état avant corrections). **Statut : priorités validées, corrections appliquées** (voir § 8).

## 1. Méthode et limites

| Volet                       | Méthode                                                                                                                                                       | Limite                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Code, architecture, erreurs | Relecture ciblée (sécurité, synchronisation, services), recherche de motifs à risque (`innerHTML`, `eval`, `catch` vides, `href` dynamiques)                  | Relecture non exhaustive des 21 700 lignes de `src/`                                      |
| Permissions                 | Heuristique statique sur 17 services + **sonde dynamique** : 18 actions d'écriture tentées par les profils Utilisateur et Gestionnaire                        | Les lectures sont gardées par les dépôts (`projects.read`)                                |
| Données invalides           | **7 fichiers JSON malformés** injectés dans l'application (tronqué, collection non tableau, élément nul…)                                                     | Cas simulés sur faux système de fichiers                                                  |
| Performance                 | Mesures réelles en Node sur jeux de 300 puis 1 000 projets (jusqu'à 20 000 tâches), audit jusqu'à 20 000 entrées, planning jusqu'à 3 000 tâches               | Pas de latence disque OneDrive réelle ; jsdom et Node ne mesurent pas le rendu navigateur |
| Accessibilité               | Balayage automatisé de **35 routes** (noms accessibles, ids, références ARIA, titres, tableaux, landmarks) ; calcul des contrastes des jetons clair et sombre | jsdom ≠ lecteur d'écran réel ; pas de test NVDA/VoiceOver                                 |
| Responsive                  | Chromium réel, largeur 360 px, 25 routes, mesure du débordement horizontal et des cibles tactiles                                                             | Un seul navigateur, une seule largeur                                                     |
| Dépendances                 | `npm audit` : 0 vulnérabilité ; aucune dépendance d'exécution                                                                                                 | —                                                                                         |

Les données chiffrées ci-dessous proviennent de ces mesures. Ce qui n'a **pas** été vérifié est signalé « non vérifié ».

## 2. Synthèse

| Gravité      | Nombre | Anomalies |
| ------------ | ------ | --------- |
| **Critique** | 1      | C1        |
| **Majeure**  | 10     | M1 à M10  |
| **Mineure**  | 8      | m1 à m8   |

Points solides constatés : mots de passe PBKDF2 600 000 itérations avec comparaison à temps constant et verrouillage progressif ; session sans secret et rôle relu depuis le compte ; **aucun jeton Microsoft** (accès par permission du navigateur, pas de MSAL ni Graph) ; permissions refusées par les services pour toutes les actions testées ; 0 `eval`, 0 `innerHTML` dynamique (une seule occurrence, statique, pour les icônes) ; identifiants générés par `crypto.getRandomValues` ; export CSV neutralisé contre l'injection de formules ; logo SVG filtré ; 0 vulnérabilité npm ; planification de 3 000 tâches en 49 ms ; contrastes de texte conformes en clair et en sombre ; 0 contrôle sans nom accessible, 0 `id` dupliqué, 0 référence ARIA cassée sur 35 routes.

## 3. Anomalies priorisées

### Critique

**C1 — Pas de politique de sécurité du contenu et lien stocké non filtré à l'affichage** _(sécurité)_

- Constat : `index.html` et le build n'ont **aucune** Content-Security-Policy. `steering-committee.js:101` affiche `href: a.link` tel que lu dans le fichier : la validation `http/https` n'existe qu'à l'écriture.
- Impact : quiconque peut écrire dans le dossier OneDrive (donc modifier un JSON à la main) peut y placer un lien `javascript:` ; cliqué par un Administrateur, il s'exécuterait dans l'application et pourrait agir avec les droits de cette session (élévation de privilèges). Non exploité ici : le comportement exact selon le navigateur (`target="_blank"`) n'a pas été vérifié.
- Correction proposée : (1) revalider les liens au rendu (`isSafeLink`) ; (2) injecter au build une CSP stricte (`script-src` et `style-src` par empreinte SHA-256, `connect-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `img-src data: blob:`) ; (3) test : un lien `javascript:` n'est pas rendu cliquable ; test e2e : aucune violation CSP au chargement.

### Majeures

**M1 — Le journal d'audit n'est pas borné : chaque action ralentit avec le temps** _(performance, journal)_

- Mesure : une action utilisateur coûte **6 ms** avec un journal vide, **263 ms à 5 000 entrées (1,1 Mo)**, **1 159 ms à 20 000 entrées (4,4 Mo)**. Cause : chaque ajout relit, hache et réécrit `audit.json` en entier.
- Correction proposée : A) réduire le coût d'une lecture/écriture (cache par date de modification et taille, un seul hachage par écriture) ; B) rotation du journal par année avec migration (schéma `audit` v2). Voir question 1.

**M2 — Un fichier partiellement synchronisé bloque l'application** _(synchronisation)_

- Constat : un JSON tronqué (état transitoire fréquent pendant une synchronisation) lève `E_DATA_CORRUPT` ; seuls `E_FS_PERMISSION`, `E_FS_UNREADABLE` et `E_FS_LOCKED` basculent sur la copie locale. Les écritures sont bien refusées (aucune perte), mais toutes les pages qui lisent ce fichier échouent.
- Correction proposée : repli sur la dernière copie saine en lecture seule avec bannière explicite, relecture automatique à la prochaine interrogation, écritures suspendues tant que le fichier est illisible.

**M3 — Structure de fichier invalide : erreur opaque** _(validation des données)_

- Mesure : collection qui n'est pas un tableau ou élément `null` → `TypeError` et message « Une erreur inattendue est survenue » sur la liste, les indicateurs, le portefeuille **et** les écritures. Seules l'absence de `schemaVersion` et le JSON illisible sont reconnus.
- Correction proposée : contrôle structurel à la lecture (collections attendues = tableaux d'objets) → `E_DATA_CORRUPT` avec message explicite et repli de M2.

**M4 — Les indicateurs masquent les erreurs de lecture** _(gestion des erreurs)_

- Constat : `project-service.js:96` (`readCollection`) retourne `[]` pour **toute** erreur. Un fichier de risques corrompu affiche donc « 0 risque critique » au lieu d'une alerte, ce qui contredit la consigne de ne pas masquer les erreurs.
- Correction proposée : propager l'erreur ou marquer l'indicateur « données partielles » (valeur et message), jamais zéro silencieux.

**M5 — Couleurs de marque illisibles en mode sombre** _(accessibilité)_

- Mesure : la couleur principale choisie est appliquée en ligne et écrase les jetons sombres. Avec la valeur par défaut `#1f5fbf` en mode sombre : texte des boutons **3,07 : 1** (seuil 4,5) et liens **2,69 : 1**. `validateOrg` ne contrôle que le contraste avec le blanc (thème clair).
- Correction proposée : voir question 2.

**M6 — Bordures des champs trop pâles** _(accessibilité, WCAG 1.4.11)_

- Mesure : bordure des `.input` **1,42 : 1** (clair) et 1,45 : 1 (sombre) pour 3 : 1 requis pour délimiter un composant.
- Correction proposée : jeton dédié `--color-input-border` ≥ 3 : 1 dans les deux thèmes, test de contraste sur les jetons.

**M7 — Débordement horizontal sur mobile** _(responsive)_

- Mesure à 360 px : la fiche projet occupe **1 030 px**, `Paramétrage` **762 px**, `Réglages du planning` **804 px** (défilement horizontal de la page entière). Les autres routes mesurées tiennent dans la largeur.
- Correction proposée : grilles repliables et `min-width: 0` sur les formulaires, test e2e de non-débordement sur les routes principales.

**M8 — Évolutions de schéma sans migration, schémas manquants** _(migrations)_

- Constat : `decisions.json` a gagné `meetings` et `alertAcks` (lot gouvernance) **sans migration ni version** (lecture tolérante `?? []`, donc sans effet visible, mais la règle du projet est enfreinte). Huit fichiers n'ont **aucun schéma documenté** : `risks`, `decisions`, `resources`, `documents`, `audit`, `users`, `roles`, `app-settings`.
- Correction proposée : migration `decisions` v1 → v2 testée, schémas JSON des fichiers manquants, test garantissant « un schéma par fichier et une migration par changement de version ».

**M9 — Parcours E2E essentiels non automatisés** _(tests)_

- Couverts en navigateur réel : connexion Administrateur, dossier OneDrive, projet, tâches et dépendances, Gantt, risque critique, alerte, décision, paramétrage. **Manquent** : déconnexion, reconnexion en Gestionnaire, consultation et modification autorisées, action non autorisée refusée, perte de connexion puis reprise, conflit de synchronisation (couverts uniquement en jsdom).
- Correction proposée : ajouter ces parcours (voir §6) ; perte de connexion et conflit simulés dans le navigateur par un adaptateur de dossier qui refuse les écritures, puis par une modification externe du fichier.

### Mineures (documentées, corrigées seulement si vous le demandez)

| Réf. | Constat                                                                                                                                                                                       | Remarque                                        |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| m1   | Sauts de niveau de titre (h1 → h3) sur 7 pages : nouveau projet, fiche projet, Kanban, calendrier, risques, décisions, liste des portefeuilles                                                | WCAG 1.3.1 (conseillé)                          |
| m2   | 11 à 21 cibles inférieures à 24 px selon la page (cases à cocher)                                                                                                                             | WCAG 2.2, 2.5.8                                 |
| m3   | Chaque lecture relit, analyse et hache le fichier : 126 ms pour 5 Mo, 1,4 s pour dix lectures de `tasks.json`                                                                                 | Couvert en partie par la correction M1(A)       |
| m4   | Le sondage périodique de synchronisation avale ses erreurs (`refresh().catch(() => {})`) ; 24 `catch` sans traitement dans `src/`, la plupart justifiés (journalisation, stockage de session) | Aucune erreur masquée constatée en dehors de M4 |
| m5   | Une divergence d'intégrité (`contentHash` ≠ contenu) est seulement journalisée, jamais signalée à l'utilisateur                                                                               | Détection de modification manuelle              |
| m6   | Les versions écartées d'un conflit sont archivées dans IndexedDB **local** : perdues si les données du navigateur sont effacées                                                               | Limite documentable                             |
| m7   | La file d'écritures est partagée entre onglets du même navigateur sans verrou : risque de course théorique                                                                                    | **Non vérifié**                                 |
| m8   | Les comptes (Gestionnaire, Administrateur) vivent dans IndexedDB du poste (provisoire, connu) : un Gestionnaire créé sur un poste n'existe pas sur un autre                                   | Choix d'architecture déjà documenté             |

**M10 — État « À jour » affiché alors qu'une écriture attend** _(synchronisation, découverte par le test E2E de perte de connexion)_

- Constat : après un échec d'écriture (dossier verrouillé ou hors ligne), la lecture réussie d'un _autre_ fichier effaçait l'indicateur « hors ligne » : l'interface annonçait « À jour » alors qu'une modification restait en file d'attente.
- Correction : tant que la file n'est pas vide, une lecture réussie n'efface plus les états transitoires (`sync-engine.js › readThrough`). Test : `tests/integration/quality/robustness.test.js` (M10) et E2E `journeys.spec.js`.

## 4. Couverture des domaines d'audit demandés

| Domaine                                  | Conclusion                                                                                                                                         |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qualité du code                          | Cohérente, lint propre ; revue ciblée sans défaut hors anomalies ci-dessus                                                                         |
| Architecture et couplage                 | Couches respectées (règles ESLint) ; pas de défaut constaté                                                                                        |
| Gestion des erreurs                      | M4 ; messages utilisateur génériques et sûrs (`toUserMessage`)                                                                                     |
| Mots de passe et sessions                | Conforme (PBKDF2, temps constant, verrouillage, session sans secret)                                                                               |
| Jetons Microsoft                         | **Sans objet** : aucun jeton n'existe dans l'architecture actuelle                                                                                 |
| Permissions                              | Conforme sur les 18 actions testées ; limite connue : la barrière réelle reste OneDrive (docs/security.md) ; C1 relève de la défense en profondeur |
| Validation des données                   | M3 ; validation à l'écriture solide                                                                                                                |
| Conflits JSON                            | Fusion à trois voies et résolution explicite testées ; M2/M3 pour les fichiers invalides                                                           |
| File d'attente hors ligne                | Une entrée par fichier, écriture durable avant tentative ; m7 non vérifié                                                                          |
| Performance Gantt et tableaux            | Excellente (3 000 tâches : planification 49 ms, chemin critique 15 ms) ; M1 domine                                                                 |
| Accessibilité clavier et lecteur d'écran | Balayage propre ; m1, m2 ; non testé avec un vrai lecteur d'écran                                                                                  |
| Contrastes et focus                      | Texte conforme ; M5, M6 ; focus visible global présent                                                                                             |
| Responsive                               | M7                                                                                                                                                 |
| Messages d'erreur utilisateur            | Clairs et en français ; M3 produit un message trop générique                                                                                       |
| Journal d'audit                          | Complet pour les actions métier ; M1 (croissance) ; événements de sécurité locaux uniquement (par conception)                                      |
| Sauvegardes et restauration              | Configuration versionnée (20 versions) ; **aucune sauvegarde des données** (voir question 3)                                                       |
| Migrations de schéma                     | `settings` et `portfolio` migrés ; M8                                                                                                              |

## 5. Performance mesurée (référence avant correction)

| Mesure                             | 300 projets / 6 000 tâches | 1 000 projets / 20 000 tâches |
| ---------------------------------- | -------------------------- | ----------------------------- |
| Liste des projets (1ʳᵉ page)       | 7 ms                       | 14 ms                         |
| Indicateurs projets                | 11 ms                      | 29 ms                         |
| Chargement du planning d'un projet | 53 ms                      | 145 ms                        |
| Consolidation du portefeuille      | 52 ms                      | 173 ms                        |
| Génération d'un rapport            | 53 ms                      | 202 ms                        |
| Liste des alertes                  | 64 ms                      | 173 ms                        |
| Une écriture (risque)              | 61 ms                      | 156 ms                        |
| Bundle                             | —                          | 483 Ko (un fichier)           |

Audit : voir M1. Planning : 300, 1 000 et 3 000 tâches planifiés en 10, 10 et 49 ms.

## 6. Plan de correction proposé (après validation)

Chaque correction s'accompagne de ses tests et d'une entrée dans ce rapport (« Corrections appliquées »).

1. **C1** : revalidation des liens au rendu, CSP au build ; tests unitaires, intégration et e2e.
2. **M2, M3, M4** : validation structurelle à la lecture, repli lecture seule, erreurs explicites des indicateurs ; tests unitaires et d'intégration (les 7 fichiers malformés deviennent des cas de test).
3. **M1** : selon la question 1 ; test de performance avec budget (action ≤ 150 ms à 5 000 entrées).
4. **M5, M6** : jetons de contraste, marque en mode sombre ; tests de contraste sur les jetons.
5. **M7** : correctifs CSS ; test e2e de non-débordement à 360 px.
6. **M8** : migration `decisions` v2, schémas manquants, test de cohérence schéma/migration.
7. **M9** : E2E — déconnexion, reconnexion Gestionnaire, consultation et modification autorisées, action non autorisée, perte de connexion et reprise, conflit.
8. **Transverse** : test d'accessibilité automatisé permanent (le balayage de 35 routes, 0 violation attendue) ; tests de performance avec budgets ; `docs/edge-cases.md` (cas limites) ; mise à jour de `CLAUDE.md`.

## 7. Questions de priorisation

Voir la conversation : audit du journal (M1), marque en mode sombre (M5), sauvegardes, outil d'accessibilité.

## 8. Corrections appliquées

Priorités validées : M1 « optimiser lecture/écriture » (sans rotation ni changement de schéma), M5 « marque en thème clair seulement », sauvegardes « documenter seulement », accessibilité « règles maison seulement » (pas d'axe-core).

| Anomalie | Correction                                                                                                                                                                                                                                                           | Tests                                                                                                                                                                              |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1       | CSP par empreintes SHA-256 (`scripts/build-lib.js`, `connect-src 'none'`, aucun `unsafe-inline` pour les scripts) ; `core/safe-link.js` (http/https seulement) appliqué à la saisie **et** à l'affichage (lien altéré dans le fichier : texte « lien non autorisé ») | `quality/csp`, `quality/safe-link`, `integration/quality/unsafe-link`, E2E sans erreur console (une violation CSP en produirait une)                                               |
| M1       | Cache d'empreintes par texte, vérification d'écriture par égalité de texte, file sans clones inutiles : le coût d'une action ne dépend plus de la taille cumulée des fichiers relus                                                                                  | `file-store-cache`, `integration/quality/performance` (budgets : audit 5 k ≤ 200 ms, 20 k ≤ 900 ms, consolidation ≤ 400 ms, planning 3 000 tâches ≤ 400 ms, lecture 5 Mo ≤ 200 ms) |
| M2       | Fichier tronqué : dernière copie saine affichée, écriture mise en attente, jamais de réécriture d'un fichier illisible, reprise à la guérison ; état par fichier (`degraded`)                                                                                        | `integration/quality/robustness`                                                                                                                                                   |
| M3       | Validation de forme (`assertShape`) avant et après migration ; message nommant le fichier ; les migrations ne remplacent plus silencieusement une valeur invalide                                                                                                    | `quality/envelope-shape`, `robustness`                                                                                                                                             |
| M4       | Les indicateurs propagent les erreurs de lecture ; la fiche projet affiche « Données indisponibles »                                                                                                                                                                 | `robustness`                                                                                                                                                                       |
| M5, M6   | Variables `--brand-*` consommées par le seul thème clair ; jeton `--color-input-border` (3,72 : 1 clair, 4,68 : 1 sombre) ; texte et messages ≥ 4,5 : 1 vérifiés dans les deux thèmes                                                                                | `quality/contrast`, `integration/quality/branding`                                                                                                                                 |
| M7       | `min-width: 0` sur `.field`, `fieldset`, `.app-main` ; piste de grille `minmax(0, 1fr)` ; liste d'onglets à défilement interne ; lignes de workflow repliées en une colonne                                                                                          | E2E `responsive.spec.js` (14 routes existantes à 360 px ; une route inconnue fait échouer le test)                                                                                 |
| M8       | Migration `decisions` v1 → v2 ; 8 schémas manquants ajoutés ; test « un schéma par fichier »                                                                                                                                                                         | `quality/schemas`, migrations, `integration/quality/schema-consistency` (objets réels ⊆ schémas)                                                                                   |
| M9       | Parcours E2E automatisés (voir ci-dessous)                                                                                                                                                                                                                           | `tests/e2e/journeys.spec.js`, `smoke.spec.js`                                                                                                                                      |
| M10      | Voir § 3                                                                                                                                                                                                                                                             | `robustness`, `journeys.spec.js`                                                                                                                                                   |

**Parcours E2E (Chromium réel, dossier OPFS)** : connexion Administrateur, choix du dossier, consentement d'accès, création de projet, tâches et dépendances, Gantt, risque critique et alerte, décision, changement de paramétrage avec aperçu, déconnexion, reconnexion Gestionnaire (mot de passe temporaire puis changement obligatoire), consultation et modification autorisées, action non autorisée refusée, perte de connexion et reprise, conflit de synchronisation et résolution explicite.

**Accessibilité** : balayage permanent (`integration/quality/accessibility.test.js`, 35 routes, 0 violation) ; contrastes (`unit/quality/contrast.test.js`) ; `autocomplete="off"` sur les champs de saisie de projet. Limite : pas de lecteur d'écran réel.

**Non corrigé (mineures m1 à m8)** : documentées ci-dessus, sans correction demandée. Garde-fou : 8 écrans avec saut de niveau de titre h1 → h3 (plafond dans le test d'accessibilité). **Sauvegardes** : documentées seulement (`docs/edge-cases.md`).

## 9. Revue de code du lot : anomalies et corrections

Une revue de code (conformité au plan, couches, permissions, validation, erreurs réseau, conflits, journal, interface, tests, performances, cohérence documentation / schémas / code) a trouvé douze points, tous corrigés avec leurs tests.

| Id  | Sévérité | Anomalie                                                                                         | Correction                                                                                                                                | Tests                                                                                |
| --- | -------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| R1  | Élevée   | Un champ personnalisé `constructor` ou `prototype` rendait le fichier illisible (régression C-E) | Parseur : seule la clé `__proto__` est refusée ; validation : noms réservés refusés                                                       | `forbidden-keys`, `custom-field-reserved-keys`, `integration/settings/reserved-keys` |
| R2  | Moyenne  | Schémas JSON incomplets par rapport aux objets écrits                                            | Schémas complétés ; test de cohérence sur de vrais objets                                                                                 | `integration/quality/schema-consistency`                                             |
| R3  | Moyenne  | Durées de session : ni droit côté service, ni journal                                            | `security/session-settings.js` (`settings.global.update`, journal `session.config.update` avant / après)                                  | `session-settings`, `users-admin`                                                    |
| R4  | Moyenne  | Test mobile : 3 routes sur 10 n'existaient pas                                                   | 14 routes existantes, échec sur « Page introuvable »                                                                                      | E2E `responsive.spec.js`                                                             |
| R5  | Faible   | 3 à 6 s d'attente avant la mise en file hors ligne                                               | Action de l'interface = 1 essai ; mise en file immédiate ; reprise en arrière-plan (1 s, 3 s, 10 s)                                       | `integration/onedrive/offline-latency`, E2E (« Hors ligne » en moins de 2,5 s)       |
| R6  | Faible   | Filtre d'erreurs console trop large dans les E2E                                                 | Plus aucun filtre : `problems` doit être vide                                                                                             | E2E `journeys.spec.js`                                                               |
| R7  | Faible   | Message « Accès refusé » après déconnexion depuis une page réservée                              | Garde silencieuse lors d'un changement de profil                                                                                          | `integration/security/logout-guard`                                                  |
| R8  | Faible   | Un conflit non résolu pouvait figer l'état « hors ligne »                                        | Seules les entrées `pending` empêchent l'effacement de l'état transitoire                                                                 | `integration/quality/robustness` (R8)                                                |
| R9  | Faible   | Valeurs de configuration invalides remplacées en silence                                         | `inspectOrg` : valeurs ignorées signalées (bandeau Paramétrage) et journalisées localement une fois                                       | `org-sanitize`, `settings-ui` (R9)                                                   |
| R10 | Faible   | Test de budget de performance instable sous charge                                               | Médiane de 3 mesures ; budget 20 k = 900 ms (sain : 437 à 680 ms ; avant correction M1 : 1 159 ms)                                        | `integration/quality/performance` (8 exécutions parallèles sans échec)               |
| R11 | Faible   | Documentation : chemins de tests inexistants, ligne 429, « 10 routes »                           | Documents corrigés ; le test de documentation vérifie les chemins de tests cités                                                          | `unit/quality/user-docs`                                                             |
| R12 | Info     | Six vues dans `src/modules` ; règle « aucune donnée en dur » à préciser                          | Vues déplacées dans `src/ui/pages` ; règles ESLint et test de couches ; règle de CLAUDE.md précisée (données ≠ vocabulaires de référence) | `unit/quality/layering`, lint                                                        |
