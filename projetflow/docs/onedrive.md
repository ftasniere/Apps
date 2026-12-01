# Intégration OneDrive (dossier synchronisé)

## Principe et choix

Les données sont des fichiers JSON dans un dossier **OneDrive synchronisé sur le poste**. L'application y accède avec la File System Access API du navigateur (Microsoft Edge ou Google Chrome) ; le client OneDrive du poste se charge d'envoyer et de recevoir les fichiers.

Microsoft Graph et MSAL.js ont été écartés : MSAL exige une origine `http(s)` et une inscription Azure, incompatibles avec une page ouverte en double-clic (`file://`). Conséquences assumées :

- navigateur **Chromium uniquement** (Firefox et Safari : message explicite, mode local) ;
- aucun jeton, aucun compte Azure, pas de CORS ni de codes HTTP ; les erreurs Graph sont traduites (voir plus bas) ;
- le navigateur **ne peut pas savoir si OneDrive a synchronisé** : l'indicateur décrit l'accès au dossier local, pas l'envoi vers le nuage (consulter l'icône OneDrive du système) ;
- la référence du dossier (`FileSystemDirectoryHandle`) est **propre à chaque navigateur** : sur chaque poste, un Administrateur choisit le dossier une fois ; ensuite tous les profils l'utilisent.

## Parcours

1. **Administrateur** : page « Emplacement des données » → « Choisir le dossier OneDrive… » (sous-dossier dédié recommandé, ex. `OneDrive\ProjetFlow` ; option de création d'un sous-dossier). L'application demande la permission, teste lecture/écriture (fichier sonde supprimé), crée les fichiers JSON manquants et le marqueur `.projetflow-dataset`, puis enregistre la référence dans IndexedDB.
2. **À chaque ouverture** : si un dossier est connu, la fenêtre de consentement s'affiche :
   - **Autoriser** : valable pour la session de l'onglet ;
   - **Autoriser une seule fois** : ce chargement seulement ;
   - **Mémoriser cette autorisation** : décision enregistrée, plus de fenêtre (le navigateur peut redemander sa propre permission : bouton « Réactiver l'accès ») ;
   - **Refuser** : mode local, aucune lecture ni écriture.
3. Les modules métier passent par `data/repositories/base-repository.js` (droits vérifiés avant toute écriture, suppression logique).

## Données mémorisées dans IndexedDB (magasin `onedrive`)

Poignée du dossier, nom, chemin affiché, horodatage de sélection, version de schéma, empreinte de configuration, statut de dernière synchronisation, décision de consentement. `driveId`, `itemId` et compte Microsoft n'existent pas avec cette API et ne sont pas stockés. Autres magasins : `write-queue` (file d'écritures), `file-cache` (dernière copie lue de chaque fichier : données utilisables hors accès), `conflict-archive` (versions écartées lors d'un conflit).

## Erreurs

| Exigence initiale | Équivalent                                     | Comportement                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 401               | `NotAllowedError` → `E_FS_PERMISSION`          | Écriture mise en file, statut « Autorisation requise », bouton de réactivation                                                                                                                                                                                                                                                                                |
| 403               | `NoModificationAllowedError` → `E_FS_READONLY` | Écritures refusées, statut « Lecture seule »                                                                                                                                                                                                                                                                                                                  |
| 404               | `NotFoundError` → `E_FS_NOT_FOUND`             | Fichier : initialisation ; dossier : nouvelle sélection                                                                                                                                                                                                                                                                                                       |
| 409               | `InvalidStateError` → `E_FS_LOCKED`            | Fichier utilisé par la synchronisation : retry puis file d'attente                                                                                                                                                                                                                                                                                            |
| réseau            | `NotReadableError` → `E_FS_UNREADABLE`         | Fichier non téléchargé/hors ligne : retry, lecture depuis la copie locale                                                                                                                                                                                                                                                                                     |
| 429, 500          | — (sans objet : pas de HTTP)                   | Aucun équivalent : l'API de fichiers ne renvoie pas de code HTTP. Le retry (backoff exponentiel et gigue, 5 essais, plafond 5 s) ne concerne que `E_FS_LOCKED` et `E_FS_UNREADABLE`, pour les rejeux en arrière-plan ; une action de l'interface met l'écriture en file **immédiatement** (1 essai), puis une reprise automatique s'enchaîne (1 s, 3 s, 10 s) |

## Écriture atomique et conflits

- Un fichier est écrit en **une seule opération** : le navigateur le remplace à la fermeture, un échec laisse l'original intact.
- Avant d'écrire, le fichier distant est relu : si son `contentHash` diffère de la base, c'est un conflit (jamais d'écrasement). Après l'écriture, une **relecture de contrôle** détecte une modification concurrente.
- Fusion à trois voies par entité (`id`) puis par champ : modifications disjointes fusionnées automatiquement (tracées) ; même champ modifié des deux côtés, ou suppression contre modification : fenêtre de résolution, choix **explicite**. La version écartée est archivée localement avant toute écriture.
- Copies de conflit créées par OneDrive (`projects-NOMDEPC.json`, `projects (1).json`) : détectées, fusionnées sur demande, puis **déplacées** dans `conflicts/` (jamais supprimées).
- Réserve : sans verrou fiable entre postes, une fenêtre de course de quelques millisecondes subsiste entre relecture et écriture ; l'historique de versions de OneDrive permet de récupérer.

## Hors ligne

Chaque écriture est enregistrée dans la file **avant** d'être tentée ; les écritures successives d'un même fichier sont fusionnées en gardant la base d'origine. Une action de l'interface n'attend **aucun** retry : si le fichier est verrouillé ou illisible, l'écriture reste en file tout de suite (« Hors ligne · n en attente ») et une reprise automatique s'enchaîne en arrière-plan (1 s, 3 s, puis 10 s). Reprise automatique (événement `online`, minuteur, bouton « Synchroniser maintenant »).

## Journal d'audit

`onedrive.consent`, `onedrive.connect`, `onedrive.disconnect`, `onedrive.folder.select`, `onedrive.init`, `onedrive.write`, `onedrive.error`, `onedrive.conflict.detected`, `onedrive.conflict.resolved`, `onedrive.queue.replay`. Noms de fichiers uniquement, jamais de contenu ni de secret ; lectures non journalisées une à une.

## À valider sur un poste réel (non testable ici)

- comportement en `file://` de `showDirectoryPicker` et de la persistance de la poignée dans IndexedDB ;
- fichiers « à la demande » de OneDrive (les cloud-only sont téléchargés à la lecture) : préférer « Toujours conserver sur cet appareil » pour le dossier de données ;
- dossiers refusés par Chromium (racine du profil, Documents, Bureau, Téléchargements) : choisir un sous-dossier ;
- noms exacts des copies de conflit selon la langue de Windows/OneDrive.
