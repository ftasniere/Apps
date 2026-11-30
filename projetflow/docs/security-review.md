# Revue de sécurité de ProjetFlow

**Statut : priorités validées, correctifs C-A, C-C, C-D, C-E et C-F appliqués (§ 10). C-B (journal chaîné) non retenu : risque accepté, documenté.**
Revue statique du code et sondes dynamiques sur **données fictives** (faux système de fichiers, IndexedDB simulé, mots de passe générés à l'exécution). Aucun secret affiché, aucune donnée réelle touchée, aucune permission contournée dans l'application réelle.

## 1. Écart entre le cadrage et le code : MSAL.js et Microsoft Graph

Le cadrage mentionne MSAL.js et Microsoft Graph. **Ils ne sont pas présents** : recherche de `msal`, `graph.microsoft`, `login.microsoftonline`, `access_token`, `Bearer` dans `src/`, `scripts/`, `package.json` et le HTML : aucun résultat. L'accès aux données se fait par le dossier OneDrive **synchronisé localement** (File System Access API), sans jeton ni appel réseau ; la politique de sécurité du contenu (CSP) interdit d'ailleurs toute connexion (`connect-src 'none'`). Conséquences pour l'audit :

- Les volets « jetons Microsoft », « appels Graph » et « permissions OneDrive (étendues OAuth) » sont **sans objet aujourd'hui** ; ils sont couverts par des **prescriptions conditionnelles** (§ 8) au cas où MSAL/Graph serait introduit.
- Les « permissions OneDrive » sont ici les **droits de partage du dossier**, qui constituent la vraie frontière de sécurité (voir V1).

## 2. Méthode et limites

| Volet                                | Méthode                                                                                                                                                                                                                     | Limite                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Authentification, session, rôles     | Relecture de `src/security/*` (893 lignes), sondes dynamiques S1 et S2 (§ 3)                                                                                                                                                | Modèle de menace local : un attaquant sans accès au poste n'est pas modélisé |
| Injection HTML / XSS                 | Recherche des puits dangereux (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `srcdoc`, `window.open`, `location =`) ; relecture de `core/dom.js` et des `href`/`src` dynamiques | Relecture ciblée, pas exhaustive des 21 700 lignes                           |
| Fichiers JSON malveillants           | Lecture de `envelope.js`, `file-store.js`, import de configuration ; chemins de fusion (`Object.assign`)                                                                                                                    | Cas prototypes non exécutés sur le dossier réel                              |
| Liens et téléchargements             | `core/safe-link.js`, `core/download.js`, export CSV, filtre du logo SVG                                                                                                                                                     | —                                                                            |
| Dépendances                          | `npm audit` : **0 vulnérabilité** ; `package-lock.json` présent ; aucune dépendance d'exécution ; aucun script `postinstall`                                                                                                | Pas d'analyse de la chaîne d'approvisionnement des binaires de test          |
| Secrets                              | Recherche par motifs (mots de passe, jetons, clés) dans `src`, `tests`, `scripts`, JSON ; recherche de clés privées dans l'historique Git ; `.gitignore`                                                                    | Recherche par motifs, non exhaustive                                         |
| Configuration `.claude`, scripts npm | Relecture de `.claude/settings.json` et de `package.json`                                                                                                                                                                   | —                                                                            |

## 3. Vulnérabilités par sévérité

Échelle : **Élevée** (compromission des droits ou des données dans le modèle de menace réaliste), **Moyenne**, **Faible**, **Info**. Aucune vulnérabilité **critique** (exécution de code à distance, vol de secret) n'a été trouvée.

### Élevée

**V1 — Les rôles ne sont pas une frontière de sécurité** _(contrôle d'accès, conception sans serveur)_

- Constat : tout le contrôle d'accès est exécuté côté client (`auth.assertCan`, matrice figée dans `permissions.js`) et les comptes sont dans l'IndexedDB **du navigateur** (`account-store.js`, provisoire). Les fichiers JSON du dossier OneDrive ne sont pas chiffrés ni signés par un secret. Quiconque a un accès en lecture au dossier lit **toutes** les données (y compris les projets « réservés aux gestionnaires », filtrés seulement par l'interface) ; quiconque a un accès en écriture les modifie (`managerRights` de `settings.json`, audit, projets…).
- Scénario S1 (preuve, données fictives) : avec la seule possibilité d'écrire dans l'IndexedDB du navigateur (outils de développement), un enregistrement de session `{ userId, credentialsVersion }` copié depuis le compte est restauré : profil obtenu **Administrateur**, sans mot de passe. Résultat observé : `admin`.
- Scénario S2 (preuve, données fictives) : remplacement du hachage du compte administrateur par celui d'un mot de passe choisi, puis connexion : profil **Administrateur** obtenu.
- Scénario S3 (raisonnement, non exploité) : sur un navigateur vierge, la « première configuration » crée un Administrateur local ; il peut alors choisir un dossier OneDrive auquel son compte Windows donne accès et modifier tout son contenu.
- Impact réel : limité par les **droits de partage du dossier** (c'est eux, pas les rôles, qui protègent les données). Les rôles protègent contre les erreurs et l'usage normal, pas contre un utilisateur malveillant de son propre poste.
- Ce que le code ne peut pas corriger : un secret côté client est lisible par son propriétaire. Les mesures sont organisationnelles et documentaires (§ 8, § 9) plus une information explicite dans l'application (correctif C-A).

### Moyenne

**V2 — Journal d'audit sans intégrité ni authenticité** _(journal d'audit)_

- Constat : `audit.json` (copie partagée des actions métier) est un fichier JSON ordinaire ; l'auteur (`actorId`) est une valeur déclarée par le client ; le journal local (IndexedDB) est borné par suppression des plus anciennes entrées (`audit.js`). Une entrée peut être modifiée ou supprimée par quiconque écrit dans le dossier, sans détection par l'application.
- Impact : répudiation (un acteur peut nier une action), journal non probant.
- Correction proposée (C-B) : **chaînage par empreinte** (chaque entrée porte l'empreinte de la précédente) avec contrôle à la lecture et alerte « journal altéré » ; requiert une version de schéma `audit` v2 **avec migration**. Limite : détecte l'altération par un outil externe, pas par un client qui recalcule la chaîne.

**V3 — `npm run dev` expose tout le dépôt sur le réseau local** _(scripts npm)_

- Constat : `"dev": "http-server . -p 5173 -c-1"` ; `http-server` écoute par défaut sur **toutes les interfaces** (`0.0.0.0`) et sert le dossier courant, donc `.git/`, `.claude/settings.local.json`, `node_modules/`, `tests/`. Scénario (non exploité, déduit de la valeur par défaut documentée de `http-server`) : un autre poste du même réseau ouvre `http://<ip>:5173/.git/config`.
- Correction (C-C) : `-a 127.0.0.1`, et ne servir que `index.html`, `src/` et `assets/` (dossier de publication dédié ou liste d'exclusion).

### Faible

**V4 — Valeurs de configuration lues dans les fichiers appliquées sans revalidation** _(fichiers JSON malveillants)_

- Constat : `applyBranding` (`app.js`) applique `org.colors.*` et `org.logo` tels que lus ; la validation (`validateOrg`) n'a lieu qu'à l'enregistrement. Un fichier modifié hors application peut y mettre une valeur arbitraire (chaîne CSS quelconque dans une variable, URL dans `logo`).
- Mitigation existante : la CSP (`img-src data: blob:`, `connect-src 'none'`) empêche tout chargement externe ; un logo `data:` est affiché dans un `<img>` (scripts inertes) ; le filtre de logo SVG est une liste noire.
- Correction (C-D) : revalider avec `validateOrg` (ou valeurs par défaut) à la lecture.

**V5 — Clés réservées (`__proto__`, `constructor`, `prototype`) acceptées dans les fichiers** _(fichiers JSON malveillants)_

- Constat : `JSON.parse` crée une propriété propre `__proto__` ; `assertShape` ne la refuse pas et plusieurs services fusionnent avec `Object.assign(target, …)`. Effet attendu : changement du prototype **de l'objet cible seulement**, pas de pollution globale. Non exploité ; à confirmer par un test de régression avant correction.
- Correction (C-E) : refuser ces clés à l'analyse (`parseEnvelope`, import de configuration) par un `reviver` et un contrôle récursif ; test de régression.

**V6 — Configuration `.claude/settings.json` trop permissive** _(configuration)_

- Constat : `Read` et `Edit` sont autorisés **sans restriction de chemin** ; seuls `./.env`, `./.env.*`, `*.pem`, `*.key` sont refusés en lecture ; `.claude/settings.json` lui-même est modifiable sans demande ; `Bash(npm run *)` autorise tout script npm (donc `npm run dev`, V3).
- Correction (C-F) : refuser `Edit(.claude/**)` et `Read` hors du projet (`~/.ssh`, `~/.aws`…), garder `ask` pour `git push`, lister les scripts npm autorisés au lieu de `npm run *`.

### Info (aucune action requise ou risque accepté)

- **I1** — L'empreinte `contentHash` des fichiers et celle des exports de configuration ne sont **pas des signatures** (aucune clé) : elles détectent la corruption, pas la falsification (n'importe qui peut les recalculer). À ne pas présenter comme une garantie d'intégrité.
- **I2** — Verrouillage progressif des connexions : compteurs locaux (contournables en vidant IndexedDB) ; un tiers sur le même navigateur peut verrouiller temporairement un identifiant (déni de service local, 30 s à 1 h).
- **I3** — Politique de mot de passe : 12 caractères minimum, différent de l'identifiant ; pas de liste de mots de passe compromis. Acceptable pour un usage local.
- **I4** — Le mot de passe temporaire est affiché une seule fois à l'administrateur (par conception) et n'est jamais stocké en clair.
- **I5** — Aucun secret trouvé dans l'arbre de travail ni dans l'historique (recherche de clés privées) ; les tests génèrent leurs mots de passe à l'exécution (`randomPassword()`).

## 4. Points solides vérifiés

- Mots de passe : PBKDF2-HMAC-SHA-256, 600 000 itérations, sel aléatoire de 16 octets, comparaison à temps constant, borne d'itérations contre les enregistrements falsifiés, calcul factice pour les identifiants inconnus (pas d'énumération par le temps), réhachage automatique si le coût augmente.
- Mots de passe temporaires : CSPRNG avec échantillonnage par rejet (sans biais), expiration, changement obligatoire.
- Session : sans mot de passe, hachage ni jeton ; rôle **relu depuis le compte** à la restauration ; `credentialsVersion` invalide les sessions après changement de mot de passe ; expiration par inactivité (30 min) et durée maximale (8 h), bornées par validation.
- Contrôle d'accès : matrice figée (`Object.freeze`), refus par défaut, `Object.hasOwn` (pas de permission héritée du prototype), vérification dans la **couche service** et non seulement dans l'interface ; sonde dynamique de 18 actions d'écriture refusées pour les profils Utilisateur et Gestionnaire (audit qualité).
- XSS : 0 `eval`, 0 `new Function`, 0 `innerHTML` dynamique ; `h()` n'écrit que des attributs fixés par le code et du texte via `createTextNode` ; seuls `href`/`src` dynamiques : logo (validé, `data:` uniquement) et liens de pièces jointes (`safeHref`, http/https) ; CSP par empreintes sans `unsafe-inline` pour les scripts, `connect-src 'none'`.
- Exports : CSV neutralisé contre l'injection de formules, PDF écrit sans dépendance, téléchargements par `Blob` local (aucune écriture ni appel externe) ; formules du paramétrage évaluées par un interpréteur restreint (liste blanche de fonctions, `Object.hasOwn`).
- Erreurs inconnues : aucun détail technique affiché (`toUserMessage`) ; la journalisation masque les clés sensibles (`password|hash|salt|token|secret`).
- Dépendances : aucune à l'exécution ; 0 vulnérabilité `npm audit` ; `.gitignore` couvre `.env*`, `*.pem`, `*.key`, `.claude/settings.local.json`.

## 5. Couverture du périmètre demandé

| Périmètre                          | Résultat                                                   |
| ---------------------------------- | ---------------------------------------------------------- |
| Authentification et mots de passe  | Solide ; V1 (S2) pour la limite du stockage local          |
| Session dans IndexedDB             | Sans secret ; V1 (S1) falsifiable avec accès à IndexedDB   |
| Contrôle d'accès par rôle          | Solide dans l'application ; V1 pour les données            |
| Autorisations interface et données | Interface et services : conformes ; **données : V1**       |
| Jetons Microsoft, appels Graph     | **Sans objet** (§ 1) ; prescriptions § 8                   |
| Permissions OneDrive               | Droits de partage du dossier : § 9                         |
| Validation des entrées, XSS, code  | Conforme ; V4, V5 en durcissement                          |
| Fichiers JSON malveillants         | Forme validée avant migration (audit qualité) ; V4, V5, I1 |
| Liens externes et téléchargements  | Conforme (`safeHref`, `Blob` local)                        |
| Journal d'audit                    | V2                                                         |
| Données de test et secrets         | Conforme (I5)                                              |
| Dépendances tierces                | Conforme (0 vulnérabilité, 0 dépendance d'exécution)       |
| `.claude` et scripts npm           | V3, V6                                                     |

## 6. Correctifs prioritaires proposés

| Id  | Vulnérabilité | Correctif                                                                                                                                                                                                | Schéma ?                       | Tests de régression prévus                                                                                                                                           |
| --- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-A | V1            | Avertissement explicite (page « Emplacement des données » et première configuration) : les rôles ne protègent pas les données ; renvoi vers les droits OneDrive (§ 9) ; documentation `docs/security.md` | Non                            | Test d'intégration du texte d'avertissement ; tests S1 et S2 conservés comme **tests de limite documentée** (ils affirment le comportement actuel et renvoient à V1) |
| C-C | V3            | `dev` : `-a 127.0.0.1` et publication restreinte à `index.html`, `src`, `assets`                                                                                                                         | Non                            | Test unitaire sur `package.json` (adresse locale, pas de service de la racine)                                                                                       |
| C-D | V4            | Revalidation de l'identité visuelle à la lecture (valeurs par défaut si invalide)                                                                                                                        | Non                            | Fichier altéré : `colors.primary: "url(https://x)"`, `logo: "https://x/a.png"` → valeurs par défaut                                                                  |
| C-E | V5            | Refus de la clé `__proto__` à l'analyse des fichiers et de l'import de configuration (étendu d'abord à `constructor` et `prototype`, corrigé en revue : voir § 11)                                       | Non                            | Fichier avec `__proto__` → `E_DATA_CORRUPT` nommant le fichier ; import de configuration refusé                                                                      |
| C-F | V6            | `.claude/settings.json` : `Edit(.claude/**)` refusé, lectures hors projet refusées, scripts npm listés                                                                                                   | Non                            | Test unitaire sur le JSON de configuration (règles de refus présentes)                                                                                               |
| C-B | V2            | Chaînage d'empreintes du journal partagé, contrôle à la lecture, alerte « journal altéré »                                                                                                               | **Oui** (audit v2 + migration) | Entrée supprimée / modifiée → alerte ; migration v1 → v2 ; chaîne valide → aucune alerte                                                                             |

Aucun de ces correctifs ne modifie un schéma, à l'exception de C-B (migration obligatoire). Aucune suppression de test existant.

## 7. Questions de validation

1. Confirmez-vous que le modèle **sans jeton ni Graph** (dossier synchronisé) est bien le modèle cible ? Sinon, l'audit des jetons et de Graph doit être refait sur le code d'authentification Microsoft à écrire.
2. Quels correctifs valider (C-A, C-C, C-D, C-E, C-F recommandés ; C-B optionnel car il demande une migration de schéma) ?
3. Faut-il consigner S1 et S2 comme tests de **limite documentée** (ils échouent le jour où une vraie barrière serveur existera) ?

## 8. Prescriptions si MSAL.js et Microsoft Graph étaient introduits

- **Jetons** : ne jamais les écrire dans IndexedDB, `localStorage`, les fichiers JSON, les journaux, les messages d'erreur ni les tests ; cache MSAL en mémoire ou `sessionStorage`, durée de vie courte ; déconnexion = purge du cache.
- **Flux** : authorization code + PKCE (aucun flux implicite) ; URI de redirection exacte ; `state` et `nonce` vérifiés.
- **Permissions Graph** : moindre privilège (`Files.ReadWrite.AppFolder` ou `Sites.Selected` ciblé) ; jamais `Files.ReadWrite.All` ni `Sites.FullControl.All` ; consentement administrateur documenté.
- **Appels** : uniquement `https://graph.microsoft.com` (liste blanche dans `connect-src` de la CSP, aujourd'hui `'none'`) ; contrôle d'ETag (`If-Match`) à l'écriture ; gestion explicite de 401, 403, 409 (conflit), 412, 429 (respect de `Retry-After`) ; aucune donnée métier dans les URL.
- **Rôles** : le jeton Microsoft authentifie la personne ; les rôles applicatifs doivent être portés par des **groupes Entra ID** ou des droits sur le dossier, pas par un fichier modifiable (voir V1).

## 9. Recommandations de configuration OneDrive et de partage

1. **Un dossier dédié** à ProjetFlow, jamais à la racine d'OneDrive ni dans un dossier déjà partagé largement.
2. **Droits de partage = droits réels** (V1) : Administrateurs et Gestionnaires en **modification** ; Utilisateurs en **lecture seule** (l'application passe alors en état « Lecture seule » et ne tente aucune écriture). Partage par **personnes nommées ou groupe**, jamais par lien « toute personne ».
3. **Désactiver le partage par lien** sur ce dossier, **expiration** des accès temporaires, revue trimestrielle de la liste des personnes.
4. **Compte professionnel** (Microsoft 365) plutôt que personnel : conformité, journal d'activité OneDrive/Purview comme **source de vérité de l'audit** (V2), rétention et corbeille d'administration.
5. **Historique des versions OneDrive activé** (restauration de fichiers altérés) ; ne pas désactiver la corbeille.
6. **Poste de travail** : session Windows protégée, chiffrement du disque (BitLocker), verrouillage automatique ; les droits d'un poste volé = ceux du compte connecté.
7. **Données sensibles** : étiquette de sensibilité Microsoft Purview sur le dossier si la politique de l'organisation l'exige ; ne pas stocker de secrets dans les fichiers de projet.
8. **Navigateur** : Edge ou Chrome à jour ; une seule personne par profil de navigateur (les comptes ProjetFlow sont locaux au profil).
9. **Déploiement du fichier** : distribuer `dist/projetflow.html` depuis un emplacement en lecture seule, avec **somme de contrôle SHA-256** publiée ; la CSP est intégrée au fichier. Ne pas héberger de copie modifiable à côté des données.
10. **Sauvegarde hors OneDrive** : copie périodique du dossier vers un emplacement distinct (un compte compromis peut altérer le dossier et ses versions).

## 10. Corrections appliquées (après validation des priorités)

Décisions : modèle cible = dossier synchronisé sans jeton (MSAL/Graph non réintroduits) ; C-A, C-C, C-D, C-E, C-F validés ; **C-B refusé** (V2 reste ouverte, risque accepté, journal OneDrive/Purview = source probante) ; S1 et S2 consignés comme tests de limite documentée. Aucun schéma modifié, aucun test supprimé.

| Id  | Vulnérabilité | Correction                                                                                                                                                                                                            | Tests de régression                                                                          |
| --- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| C-A | V1            | `security/notice.js` : avertissement (alerte) sur « Emplacement des données » et à la première configuration ; `docs/security.md` corrigé (la phrase « une session falsifiée n'élève aucun droit » était trompeuse)   | `integration/security/known-limits.test.js` (S1, S2, deux affichages de l'avertissement)     |
| C-C | V3            | `scripts/dev-server.js` (sans dépendance) : 127.0.0.1 seulement, seuls `index.html`, `src/`, `assets/` servis, traversée refusée ; dépendance `http-server` retirée (lockfile : 605 lignes en moins, `npm audit` : 0) | `unit/quality/dev-server.test.js` (liaison locale, 10 chemins interdits en 404, script npm)  |
| C-D | V4            | `resolveOrg` revalide à la lecture : couleur `#rrggbb` lisible, logo image intégrée sans contenu actif, droits booléens ; `mergeOrg` (sans revalidation) conservé pour **valider** les saisies                        | `unit/quality/org-sanitize.test.js` ; test existant « couleur principale illisible refusée » |
| C-E | V5            | `core/safe-json.js` : clé `__proto__` refusée à n'importe quelle profondeur (voir § 11 pour `constructor` et `prototype`) (fichiers de données et import de configuration) ; les valeurs textuelles restent libres    | `unit/quality/forbidden-keys.test.js` (4 fichiers hostiles, 1 fichier ordinaire, import)     |
| C-F | V6            | `.claude/settings.json` : `Edit(.claude/**)` refusé, lectures `~/.ssh`, `~/.aws`, `~/.config/gcloud`, `~/.gnupg` refusées, scripts npm listés, `dev` et `format` à confirmer                                          | `unit/quality/claude-settings.test.js`                                                       |

**Une régression introduite puis corrigée pendant le lot** : la première version de C-D masquait aussi les saisies invalides (la couleur illisible était remplacée par la valeur par défaut avant validation) ; détectée par le test existant, corrigée en séparant `mergeOrg` (saisie) et `resolveOrg` (lecture).

**Risques résiduels** : V1 (limite de conception, mitigée par les droits OneDrive, § 9), V2 (accepté), I1 à I3. Test de performance « journal d'audit » parfois instable quand la machine est chargée (budget de temps) : passe isolément.

## 11. Corrections issues de la revue de code

La revue de code du lot a trouvé une **régression de mon correctif C-E** : refuser les clés `constructor` et `prototype` à l'analyse rendait un fichier **illisible** (`E_DATA_CORRUPT`) dès qu'un champ personnalisé portait l'un de ces noms, que la validation acceptait. Corrections :

- le parseur ne refuse plus que `__proto__`, seule clé qui change le prototype lors d'une fusion `Object.assign` ; `constructor` et `prototype` restent de simples propriétés ;
- la validation des champs personnalisés **refuse** ces deux noms comme clé (« La clé « … » est réservée : choisissez-en une autre. ») ;
- les durées de session sont réglées par un service (`security/session-settings.js`) qui exige `settings.global.update` et journalise `session.config.update` (avant / après).

Tests : `forbidden-keys.test.js`, `custom-field-reserved-keys.test.js`, `integration/settings/reserved-keys.test.js`, `session-settings.test.js`.

## 12. Module « Documentation projet » (ajout)

Revue du module sous l'angle de V1 (les rôles ne sont pas une frontière) : **aucune nouvelle frontière n'est prétendue**.

- **Confidentialité** (public, interne, restreint, confidentiel) : règle d'interface et de service. `documents.json` reste lisible par toute personne qui accède au dossier ; le texte indexé et les métadonnées y sont en clair. Les fichiers sensibles doivent être protégés dans OneDrive ou SharePoint, et le texte indexé laissé vide pour les contenus confidentiels (`docs/documents.md`).
- **Contenus et liens** : tout contenu saisi est affiché comme du texte (`h()`, jamais `innerHTML`) ; les liens sont limités à http et https (`safeHref`) et ouverts avec `noopener noreferrer` ; un chemin de fichier généré est un nom **simple** (aucune traversée, aucun séparateur) et n'écrase jamais un fichier existant.
- **Modèles** : variables fermées, aucune expression, aucun HTML interprété ; le HTML généré embarque une CSP qui interdit tout script ; le DOCX n'a ni macro ni contenu actif.
- **Signature simple** : l'empreinte SHA-256 détecte une modification postérieure de la version signée ; elle ne prouve pas l'identité du signataire au-delà du compte local (V1).
- **Journal** : actions sensibles `document.*` recopiées dans `audit.json` ; la consultation reste locale au poste (aucune donnée de lecture n'est écrite sur OneDrive).

## 13. Module « Communication projet » (ajout)

- **Aucun envoi automatique** : pas de serveur ni d'accès réseau (la CSP n'autorise aucun `connect-src`). La diffusion est préparée (lien `mailto:` encodé, texte à copier) et enregistrée **après confirmation explicite** ; l'enregistrement est vérifié contre l'empreinte du contenu validé. Le canal **webhook est refusé** : une adresse de webhook est un secret, jamais stockée dans les fichiers.
- **Données personnelles** : les parties prenantes sont des **références** (pas d'annuaire) avec consentement facultatif ; elles restent **lisibles par toute personne qui accède au dossier** (V1). La confidentialité d'une fiche est une règle d'interface et de service, pas une barrière. Recommandation : limiter les droits sur le dossier et éviter les données sensibles.
- **Contenus** : titres, messages, comptes rendus et notes sont affichés comme du texte (`h()`, jamais `innerHTML`) ; les liens sont limités à http et https (`safeHref`) et ouverts avec `noopener noreferrer` ; les modèles de message n'acceptent que des **variables fermées**.
- **Séparation des tâches** : l'auteur ne valide pas sa propre communication (dérogation d'un Administrateur avec motif, journalisée) ; les droits `communication.*` sont déclarés dans la matrice figée et revérifiés par les services.
- **Journal** : actions sensibles recopiées dans `audit.json` ; l'état « lue » d'une notification reste local au poste.
- **Anomalie corrigée** : `communication-plan.json` ressemblait à une copie de conflit de `communication.json` ; le détecteur ignore désormais tout fichier de données connu.

## 14. Module « Météo projet et PowerPoint » (ajout)

- **Première dépendance d'exécution** : PptxGenJS 4.0.1 (MIT) embarquée dans `projetflow.html` (≈ +460 Ko) ; l'exception à « sans dépendance runtime » est consignée dans `CLAUDE.md`. `npm audit` signalait 2 vulnérabilités élevées dans sa dépendance transitive `image-size` (analyseurs d'images en boucle infinie) : **corrigées** par `overrides` (`image-size` ≥ 2.0.3, `npm audit` : 0), et le code d'`image-size` est de toute façon **absent du fichier construit** (champ `browser` de PptxGenJS ; test `unit/quality/pptx-bundle`).
- **Aucune donnée vers un tiers** : la CSP interdit toute connexion (`connect-src 'none'`), ce qui bloquerait aussi le seul chemin réseau de la bibliothèque (images par adresse) ; seules des images `data:` PNG et JPEG sont embarquées. Vérifié dans un vrai navigateur (téléchargement et enregistrement OPFS, sans erreur de console).
- **Contenus** : les textes du projet (titres de risques, décisions…) sont écrits **comme texte** dans le .pptx ; les liens d'un modèle sont limités à http et https ; un modèle ne peut contenir ni expression ni HTML.
- **Journal** : `weather.*` et `presentation.*` recopiés dans `audit.json` ; le journal des générations ne contient que des métadonnées (jamais le fichier).
- **Limite** : un fichier .pptx n'est pas chiffré ni signé ; il est enregistré dans le dossier de données, donc lisible par qui accède au dossier OneDrive (V1).

## 15. Module « Boîte à outils méthodologique » (ajout)

- **Contenu non fiable** : le contenu long est un tableau de blocs JSON rendu en nœuds texte (aucun `innerHTML`) ; les liens (références, liens utiles, modèles) sont limités à http et https à l'écriture **et** à l'affichage (`safeHref`).
- **Droits** : actions déclarées dans la matrice figée et vérifiées dans la couche service ; l'Administrateur peut seulement **restreindre** les droits, jamais les élargir (un fichier modifié à la main ne peut pas non plus les élargir).
- **Import** : analyse par `core/safe-json.js` (`__proto__` refusé), 5 Mo et 2 000 fiches au plus, brouillons uniquement, aucune fusion de taxonomie.
- **Modèles de document** : variables fermées du moteur des documents (aucune expression) ; fichier généré écrit sans écrasement dans le dossier de données.
- **Journal** : actions `methodology.*` recopiées dans `audit.json` ; les consultations restent locales au poste.
- **Limite** : les rôles ne protègent pas le contenu des fichiers JSON, lisible par qui accède au dossier OneDrive (V1).

## 16. Intégration des modules (ajout)

- **Droits** : la recherche, les notifications, les liens et les tableaux de bord lisent les **services** et sources des modules (visibilité des projets, confidentialité des documents, statut des fiches) : aucun contournement des droits par un index. Aucun index n'est stocké.
- **Contenu non fiable** : résultats, extraits, notifications et libellés liés sont rendus en nœuds texte ; le paramètre `?focus=` est utilisé comme valeur de sélecteur après neutralisation des guillemets ; `__proto__` est ignoré dans la requête.
- **Données personnelles** : « lu », catégories masquées et journal des notifications restent dans IndexedDB, par personne et par poste.
- **Journal** : `notification.important` est local au poste (non recopié dans `audit.json`) pour qu'une simple ouverture n'écrive rien sur OneDrive.
