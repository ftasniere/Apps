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

- Enregistrement IndexedDB : `sessionId`, `userId`, `credentialsVersion`, `issuedAt`, `lastActivityAt`. Ni mot de passe, ni hachage, ni jeton, ni rôle : le rôle est relu depuis le compte à la restauration (une session falsifiée n'élève aucun droit).
- Expiration par inactivité (30 min) et durée maximale (8 h), configurables de 1 min à 24 h (page Utilisateurs, stockées dans les préférences de l'appareil).
- Les jetons Microsoft ne sont jamais stockés en clair (lot OneDrive).

## Audit

Actions : `login.success`, `login.failure`, `login.locked`, `logout`, `session.expired`, `account.create`, `account.disable`, `account.enable`, `role.change`, `password.reset`, `password.change`. Champs : id `aud_…`, date UTC, acteur, action, objet, ancienne/nouvelle valeur, motif. Les clés sensibles (mot de passe, hachage, sel, jeton, secret) sont retirées avant écriture.

## Stockage provisoire des comptes

`src/security/account-store.js` conserve les comptes dans IndexedDB **en attendant** `file-store.js` (dérogation validée). Remplacer par un adaptateur `users.json` au lot OneDrive.
