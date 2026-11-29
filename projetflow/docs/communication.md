# Communication projet

Planifier, produire, valider, diffuser et tracer la communication d'un projet : plan de communication, parties prenantes, communications, réunions et comptes rendus, notifications. ProjetFlow ne stocke que des **métadonnées, références, versions et statuts** : les pièces jointes restent dans OneDrive, SharePoint ou Teams. **ProjetFlow n'envoie rien** (aucun serveur) : la diffusion est **préparée** (lien de messagerie, texte à copier) puis **enregistrée après confirmation explicite**. Règles métier **pures** dans `src/modules/communication/`, services orchestrés (droit → validation → transaction → audit), dépôts dans `src/data/repositories/`, assemblage dans `src/composition/communication.js`, écrans dans `src/ui/pages/communication*.js`, `stakeholders.js`, `meetings.js`.

## Données

Cinq fichiers, tous en **schéma v1** (fichiers neufs : aucune migration, aucun schéma existant modifié) :

| Fichier                   | Collections                                                   | Contenu                                                                                        |
| ------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `communication.json`      | `communications`, `messageTemplates`, `communicationSettings` | Communications, modèles de message, réglages (seuil de la matrice, motif d'auto-validation)    |
| `stakeholders.json`       | `stakeholders`                                                | Parties prenantes (suppression logique, interactions et engagement intégrés)                   |
| `meetings.json`           | `meetings`                                                    | Réunions (ordre du jour, décisions, actions, risques, compte rendu)                            |
| `communication-plan.json` | `plans`                                                       | Un plan par projet (objectifs, publics, messages clés, canaux, éléments, indicateurs)          |
| `comm-notifications.json` | `notificationConfigs`, `notificationLog`                      | Règles de déclenchement et historique (distinct des notifications internes de `settings.json`) |

Le nom `communication-plan.json` ressemble à une copie de conflit OneDrive de `communication.json` : le détecteur ignore désormais tout nom de fichier de données (`file-store.js`, test dédié). Le module est désactivable (**Paramétrage → Modules**).

## Communications

- **Statuts** : brouillon → en revue → validé → programmé → envoyé → archivé. `TRANSITIONS` (`communication-model.js`) : la diffusion (`sent`) n'est atteignable que depuis « validé » ou « programmé ».
- **Minimum requis** : objet, type, audience, canal. La **soumission** exige un validateur et un message.
- **Validation** : par une tierce personne. L'auteur ne valide pas lui-même ; un Administrateur le peut avec un **motif** (journalisé, réglable). Une personne liée à un compte ne peut être représentée que par ce compte. Un refus exige un commentaire. La validation enregistre une **empreinte SHA-256** du contenu (type, objet, audience, canal, message, destinataires).
- **Modifier annule la validation** : tout changement de contenu d'une communication en revue, validée ou programmée la renvoie en brouillon.
- **Diffusion** (`send`) : exige `confirm: true`, le statut « validé » ou « programmé », et que l'empreinte actuelle soit celle de la validation (un fichier modifié à la main est détecté). Elle enregistre qui, quand, le mode, les destinataires et l'empreinte (`diffusion.simulated: true`) et **ne transmet rien**.
- **Canaux et mode de diffusion** : e-mail → lien `mailto:` (adresses en copie cachée, message tronqué à 1 500 caractères) ; Teams → texte à copier ; réunion, SharePoint, intranet, newsletter, affichage, présentation → diffusion manuelle.
- **Liens** : documents, décisions, risques, jalons, réunions du même projet (existence vérifiée) ; navigation depuis le risque ou la décision.
- **Récurrence** : occurrences **calculées** (`occurrences`), jamais stockées ; un mensuel le 31 donne le dernier jour de chaque mois.
- **Indicateurs** : prévues, réalisées, en retard (date passée, non envoyée), en attente de validation ; **couverture** = part des parties prenantes actives informées (communication envoyée) dans leur fréquence.

## Parties prenantes

Nom, rôle, organisation, influence et intérêt (1 à 5), soutien, canal et fréquence préférés, référence de contact, notes, **consentement** (oui/non, date, base), **plan d'engagement** (objectif et actions) et **historique des interactions** (100 au plus). **Matrice** 5×5 en SVG inline avec quatre quadrants (seuil « fort » réglable de 2 à 5, 3 par défaut) et tableau équivalent ; l'impact = influence × intérêt classe les plus concernées. Suppression **logique** avec motif obligatoire. Une fiche « confidentielle » est masquée aux Utilisateurs (règle d'interface et de service, **pas une barrière** : les coordonnées sont lisibles par tout accès au dossier OneDrive).

## Réunions et comptes rendus

Types : comité de pilotage, revue de projet, atelier, point d'équipe, revue de risques. Obligatoires : titre, type, date et heure, **animateur**, **ordre du jour**. Participants et absents (sans recouvrement), sujets, décisions, risques, blocages, pièces jointes (liens http/https). Une **action** exige un responsable et une échéance ; elle devient une **tâche** du planning (`actionToTask`) ; une décision devient une **décision de gouvernance** (`decisionToGovernance`, sans doublon). Le **compte rendu** est généré depuis un modèle à variables fermées (texte brut) et peut être enregistré comme **document** de type « Compte rendu ». L'heure est conservée telle que saisie (aucune conversion de fuseau).

## Notifications

Six déclencheurs paramétrables par l'Administrateur (risque critique, retard, dépassement de budget, décision en attente, document à valider, action en retard) : activation, canaux, rôles et personnes destinataires, fréquence (immédiate, quotidienne, hebdomadaire). **Pas de tâche planifiée** : un Gestionnaire ou un Administrateur qui ouvre le centre déclenche l'évaluation, dédupliquée par empreinte et par fenêtre de fréquence. Seule la **notification dans l'application** est automatique ; e-mail et Teams restent « à envoyer » jusqu'à confirmation explicite ; le **webhook est refusé** (une adresse de webhook est un secret : jamais stockée). L'état « lue » est **local au poste** (IndexedDB).

## Permissions

| Action                                                                                       | Utilisateur | Gestionnaire | Administrateur |
| -------------------------------------------------------------------------------------------- | :---------: | :----------: | :------------: |
| Consulter communications, plan, parties prenantes autorisées, réunions, notifications reçues |     ✅      |      ✅      |       ✅       |
| Créer, modifier, valider, programmer, diffuser, parties prenantes, réunions, modèles         |      —      |      ✅      |       ✅       |
| Règles de notification, réglages (seuil, motif d'auto-validation)                            |      —      |      —       |       ✅       |

Droits `communication.*` dans `src/security/permissions.js`, revérifiés par chaque service. Actions sensibles `communication.*`, `stakeholder.*`, `commplan.*`, `commnotif.*` recopiées dans `audit.json`.

## Écarts assumés

- **Aucun envoi réel** (e-mail, Teams, webhook) : pas de serveur ; la diffusion est préparée et enregistrée.
- Le cahier des charges cite le modèle de message « configurable par l'Administrateur » ; le tableau de permissions l'ouvre aux Gestionnaires : le **tableau** a été retenu.
- Réunions **séparées** des comités de pilotage de la gouvernance ; décisions et risques passent par les services de gouvernance.
- Pas de suppression des communications (archivage seulement) ; pas de HTTP 429 (accès par dossier synchronisé).

## Tests

`tests/unit/communication/` (modèle), `tests/integration/communication/` (communications, parties prenantes et plan, réunions, notifications, résilience OneDrive, écrans), `tests/integration/quality/` (cohérence des schémas, accessibilité de 16 routes, performance), `tests/e2e/communication.spec.js`.
