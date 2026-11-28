# Documentation projet

Bibliothèque documentaire des projets : **métadonnées** de documents, versions, revue et validation, modèles, liens avec les autres objets du projet, confidentialité et diffusion. ProjetFlow ne stocke **que des métadonnées** (et le texte indexé que vous choisissez de saisir) : les fichiers restent dans OneDrive, SharePoint ou Teams, sauf ceux **générés depuis un modèle**, que l'application écrit dans le dossier de données. Règles métier **pures** dans `src/modules/documents/`, services orchestrés (droit → validation → transaction → audit), dépôt dans `src/data/repositories/document-repository.js`, assemblage dans `src/composition/documents.js`, écrans dans `src/ui/pages/document*.js`.

## Données

| Fichier          | Collection         | Contenu                                                                                                      |
| ---------------- | ------------------ | ------------------------------------------------------------------------------------------------------------ |
| `documents.json` | `documents`        | Un enregistrement **par document** ; ses versions sont des instantanés de métadonnées dans `versions[]`      |
|                  | `templates`        | Modèles de documents (nom, type, format, corps à variables fermées, version)                                 |
|                  | `documentSettings` | Un enregistrement `documents` : types, catégories, dérogation, durée du verrou, journal, alerte d'expiration |
| `resources.json` | `resources`        | Champ `accountLogin` (schéma v2) : lie une personne au compte qui se connecte                                |
| `audit.json`     | `entries`          | Actions `document.*` (sauf `document.consult`, local au poste) et `resource.link-account`                    |

`documents.json` passe en **schéma v2** et `resources.json` en **v2** : migrations `documents-v1-to-v2.js` et `resources-v1-to-v2.js`, appliquées **en mémoire à la lecture**, réécrites à la première écriture. Favoris et documents récents sont **locaux au poste** (IndexedDB, `kvs.preferences`), jamais écrits sur OneDrive.

## Cycle de vie

Brouillon → En revue → À valider → Validé → Publié → Obsolète → Archivé ; **Supprimé** est une suppression **logique** (historique conservé, visible des seuls Administrateurs). Transitions autorisées : `TRANSITIONS` dans `document-model.js`.

- Seul un **brouillon** est modifiable. Pour faire évoluer un document publié : **Nouvelle version** (motif obligatoire), qui repasse la fiche en brouillon et conserve l'instantané de la version publiée.
- **Publication** : uniquement après validation, sauf si l'Administrateur a autorisé la dérogation (alors **motif obligatoire**, journalisé).
- Un document validé ou publié dont la **date d'expiration** est dépassée est **affiché** obsolète (`effectiveStatus`) ; le statut stocké n'est pas réécrit.
- **Verrou d'édition** : bail de 30 minutes par défaut (réglable), levé à l'enregistrement. C'est un **bail**, pas un mutex : le verrou expiré peut être repris, et un Administrateur peut le forcer.

## Versions

Chaque version est un instantané des champs de `VERSIONED_FIELDS` (métadonnées, lien, empreinte, texte indexé…), jamais des commentaires ni des revues. Fonctions : historique, **comparaison** de deux versions champ par champ, **restauration** (crée une nouvelle version, n'efface rien). Plafonds : 100 versions, 200 commentaires, 20 000 caractères de texte indexé.

## Revue et validation

Demande de revue (relecteurs) → réponse de chaque relecteur (acceptée, refusée, à compléter) → **décision de validation** du validateur. Toutes acceptées ⇒ « À valider » ; un refus ou « à compléter » renvoie au brouillon avec le commentaire. La validation est une **signature simple** : l'**empreinte** (SHA-256 de l'identifiant, de la version, du titre, de l'empreinte du fichier, du lien et du texte indexé) lie la décision à la version exacte. Une personne rattachée à un compte (`accountLogin`) ne peut être représentée que par ce compte ou par un Administrateur.

## Modèles et génération

10 modèles standards (charte, business case, plan de projet, plan de communication, compte rendu, rapport d'avancement, PV de décision, registre des risques, livrable, bilan de clôture), importables en un clic (`default-templates.js`), plus les modèles de l'organisation (créer, modifier, dupliquer, supprimer). Le moteur (`document-template-engine.js`) n'interprète **que des variables fermées** (`{{projet.nom}}`, `{{date.jour}}`…) et trois blocs répétés (`{{#risques}}`, `{{#decisions}}`, `{{#jalons}}`) : **aucune expression, aucun code**. Les valeurs sont aplaties en texte puis échappées (HTML) ; un contenu `<script>` d'un titre de risque reste du texte.

Formats : **HTML** (autonome, CSP restrictive intégrée), **Markdown**, **DOCX** (archive ZIP « stored » écrite par `docx-writer.js`, sans dépendance). Le fichier est écrit par `file-store.writeAttachment` dans `documents/<code projet>/` (noms simples, **jamais d'écrasement** : suffixe `-2`, `-3`…), puis la fiche est créée en **brouillon** avec nom, taille, type MIME, empreinte, texte indexé, `sourcePath` et `fromTemplate`. Si l'écriture du fichier échoue, **aucune fiche** n'est créée.

## Liens et traçabilité

Un document se lie à un projet, une phase, un jalon, un livrable, une tâche, un risque, une décision, un changement ou une réunion (`linkedEntities[]`). Un document sans lien est **orphelin** (liste dans « Diffusion et notifications »). Navigation croisée : « Documents liés » depuis les risques et les décisions, route `/documents/lies/:type/:entityId`.

## Confidentialité et diffusion

Niveaux : public, interne, restreint, confidentiel. Public/interne : tous ; restreint : Gestionnaires et Administrateurs ; confidentiel : Administrateurs et personnes impliquées. **C'est une règle d'interface et de service, pas une barrière** : le dossier OneDrive reste lisible par quiconque y a accès (voir `docs/security-review.md`). Pour un contenu réellement confidentiel, ne stockez pas le texte dans ProjetFlow et protégez le fichier source côté OneDrive/SharePoint.

Diffusion : liste de diffusion, notification à la publication, **rediffusion** d'un document publié (`reviews.distribute`, historique conservé). Journal de consultation : désactivé par défaut ; activé, il est **local au poste** (action `document.consult`, non recopiée dans `audit.json`).

## Permissions

| Action                                                                                          | Utilisateur | Gestionnaire | Administrateur |
| ----------------------------------------------------------------------------------------------- | :---------: | :----------: | :------------: |
| Lire la bibliothèque, les modèles, les fiches autorisées                                        |     ✅      |      ✅      |       ✅       |
| Créer, modifier un brouillon, demander une revue, valider, publier, diffuser, gérer les modèles |      —      |      ✅      |       ✅       |
| Commenter, lier, changer la confidentialité, archiver                                           |      —      |      ✅      |       ✅       |
| Supprimer logiquement, restaurer, réglages du module, lier une personne à un compte             |      —      |      —       |       ✅       |

Les droits sont définis dans `src/security/permissions.js` (`documents.*`) et revérifiés par chaque service.

## Écarts assumés

- **Identifiant d'élément OneDrive** : non obtenable sans Microsoft Graph (hors périmètre) ; champ facultatif, saisi à la main.
- **Pas d'équivalent HTTP 429** : l'accès se fait par le système de fichiers local ; les erreurs 401/403/404/409 correspondent à permission refusée, lecture seule, fichier absent et conflit de révision (voir `docs/onedrive.md`).
- **Utilisateur** : peut consulter mais pas commenter (le commentaire exige un droit d'écriture).
- **Confidentialité** : règle d'interface et de service, pas une barrière (voir plus haut).

## Tests

`tests/unit/documents/` (modèle, validateur, recherche, migration, moteur de modèles, DOCX, préférences), `tests/integration/documents/` (CRUD, versions, revue et publication, liens, modèles et génération, résilience OneDrive, écrans), `tests/integration/quality/schema-consistency.test.js` (schéma), `tests/integration/quality/accessibility.test.js` (routes du module), `tests/e2e/documents.spec.js` et `tests/e2e/responsive.spec.js` (parcours réel et 360 px).
