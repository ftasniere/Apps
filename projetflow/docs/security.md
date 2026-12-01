# Sécurité et profils

## Modèle de menace (limites assumées)

ProjetFlow n'a pas de serveur : l'authentification s'exécute dans le navigateur.

- **La barrière réelle est le partage OneDrive.** Quiconque peut lire le dossier peut lire `users.json` (hachages compris) et les données. Les contrôles ci-dessous protègent l'interface et les services, pas les fichiers.
- Les hachages PBKDF2 ralentissent une attaque hors ligne sans l'empêcher : utiliser des mots de passe longs.
- Le verrouillage est **local à l'appareil** (IndexedDB) : c'est un frein, pas une garantie.
- Les échecs de connexion d'un poste en lecture seule sont journalisés localement (file `audit-outbox`) et seront envoyés vers `audit.json` via `file-store.js` lors d'une synchronisation avec droit d'écriture.

## Profils et permissions

Matrice définie en code (`src/security/permissions.js`), figée, refus par défaut. Tout nouveau module y déclare ses permissions.

| Permission                                              | Utilisateur | Gestionnaire | Administrateur |
| ------------------------------------------------------- | :---------: | :----------: | :------------: |
| `projects.read` Consulter un projet                     |      ✔      |      ✔       |       ✔        |
| `projects.create` Créer un projet                       |      ✘      |      ✔       |       ✔        |
| `projects.update` Modifier un projet                    |      ✘      |      ✔       |       ✔        |
| `risks.manage` Gérer les risques                        |      ✘      |      ✔       |       ✔        |
| `resources.manage` Gérer les ressources                 |      ✘      |      ✔       |       ✔        |
| `users.manage` Gérer les utilisateurs                   |      ✘      |      ✘       |       ✔        |
| `onedrive.select-folder` Dossier OneDrive               |      ✘      |      ✘       |       ✔        |
| `settings.global.update` Paramétrage                    |      ✘      |      ✘       |       ✔        |
| `audit.read` Consulter l'audit                          |      ✘      |      ✔       |       ✔        |
| `account.change-own-password`                           |      ✘      |      ✔       |       ✔        |
| `projects.archive` Archiver un projet                   |      ✘      |      ✔       |       ✔        |
| `projects.delete` Suppression logique                   |      ✘      |      ✘       |       ✔        |
| `projects.export` Exporter les projets                  |      ✔      |      ✔       |       ✔        |
| `tasks.manage` Piloter le planning                      |      ✘      |      ✔       |       ✔        |
| `decisions.manage` Décisions, changements, comités      |      ✘      |      ✔       |       ✔        |
| `decisions.decide` Trancher une décision ou une demande |      ✘      |      ✔       |       ✔        |
| `alerts.acknowledge` Acquitter une alerte               |      ✘      |      ✔       |       ✔        |

« Projet autorisé » : un projet de visibilité `managers` est masqué au profil Utilisateur (`can(role, permission, projet)`), voir `docs/projects.md`.

## Comptes et mots de passe

- Un compte = un rôle (Gestionnaire ou Administrateur). Le profil de session est le rôle du compte.
- PBKDF2-HMAC-SHA-256, 600 000 itérations, sel aléatoire de 16 octets par hachage, comparaison à temps constant. Réhachage transparent si le coût enregistré est inférieur au coût courant.
- Politique : 12 caractères minimum, différent de l'identifiant.
- Message d'échec unique (« Identifiant ou mot de passe incorrect ») et calcul factice pour un identifiant inconnu.
- Verrouillage après 5 échecs : 30 s, 1 min, 5 min, 15 min, 1 h ; échecs oubliés après 24 h.
- **Première configuration** : sans administrateur actif, le choix du profil Administrateur propose de créer le premier compte (audité).
- **Réinitialisation** (Administrateur) : mot de passe temporaire aléatoire de 16 caractères, affiché une fois, valable 24 h, changement obligatoire à la connexion ; les sessions existantes du compte sont invalidées (`credentialsVersion`).
- Garde-fou : le dernier administrateur actif ne peut être ni rétrogradé ni désactivé.

## Session

- Enregistrement IndexedDB : `sessionId`, `userId`, `credentialsVersion`, `issuedAt`, `lastActivityAt`. Ni mot de passe, ni hachage, ni jeton, ni rôle : le rôle est relu depuis le compte à la restauration : un enregistrement ne peut pas **ajouter** de droits à un compte, mais quiconque écrit dans l'IndexedDB peut restaurer la session d'un compte existant (limite V1 ci-dessous).
- Expiration par inactivité (30 min) et durée maximale (8 h), configurables de 1 min à 24 h (page Utilisateurs, stockées dans les préférences de l'appareil).
- Les jetons Microsoft ne sont jamais stockés en clair (lot OneDrive).

## Audit

Actions : `login.success`, `login.failure`, `login.locked`, `logout`, `session.expired`, `account.create`, `account.disable`, `account.enable`, `role.change`, `password.reset`, `password.change`. Champs : id `aud_…`, date UTC, acteur, action, objet, ancienne/nouvelle valeur, motif. Les clés sensibles (mot de passe, hachage, sel, jeton, secret) sont retirées avant écriture.

## Stockage provisoire des comptes

`src/security/account-store.js` conserve les comptes dans IndexedDB **en attendant** `file-store.js` (dérogation validée). Remplacer par un adaptateur `users.json` au lot OneDrive.

## Limites de la sécurité côté client (revue de sécurité)

Détail et preuves : `docs/security-review.md`. En bref :

- **Les rôles ne protègent pas les données** (V1). Avec l'accès à l'IndexedDB du navigateur, une session peut être restaurée sans mot de passe (S1) ou le hachage d'un compte remplacé (S2) ; avec l'accès au dossier OneDrive, les fichiers JSON sont lisibles et modifiables sans l'application. La seule barrière réelle est le **partage du dossier OneDrive** (modification pour Gestionnaires et Administrateurs, lecture seule pour les autres). Un avertissement est affiché à la première configuration et sur « Emplacement des données » (`src/security/notice.js`). Les tests `tests/integration/security/known-limits.test.js` figent ce comportement : ils doivent être remplacés si une barrière serveur est introduite.
- **Fichiers du dossier = entrées non fiables** : clé `__proto__` refusée à l'analyse (`core/safe-json.js`) ; noms `constructor` et `prototype` refusés comme clés de champs personnalisés ; identité visuelle (couleurs, logo) et droits des gestionnaires revalidés à la lecture (`resolveOrg`) ; liens filtrés à l'affichage (`core/safe-link.js`) ; forme des collections contrôlée (`assertShape`).
- **Journal d'audit non probant** (V2, risque accepté) : `audit.json` n'est pas chaîné ; la source probante est le journal d'activité OneDrive/Microsoft 365.
- Les empreintes `contentHash` détectent la corruption, ce ne sont pas des signatures.
- **Serveur de développement** : `npm run dev` (`scripts/dev-server.js`) n'écoute que sur 127.0.0.1 et ne sert que `index.html`, `src/` et `assets/`.
- **Configuration `.claude/settings.json`** : `Edit(.claude/**)` refusé, lectures hors projet (`~/.ssh`, `~/.aws`…) refusées, scripts npm autorisés listés (`dev`, `format` à confirmer).
