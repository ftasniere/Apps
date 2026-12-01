# Guide utilisateur de ProjetFlow

Ce guide s'adresse aux **collaborateurs** (profil Utilisateur) et aux **chefs de projet** (profil Gestionnaire). Les administrateurs fonctionnels trouveront la suite dans le [guide de l'Administrateur](admin-guide.md). Les questions courantes sont dans la [FAQ](faq.md) et la liste de mise en route dans la [checklist d'adoption](onboarding-checklist.md).

> **Captures d'écran.** Les encadrés « 🖼️ CAPTURE À INSÉRER » marquent l'endroit d'une capture à ajouter. Déposez les images dans `docs/images/` sous le nom indiqué, puis remplacez l'encadré par `![description](images/nom.png)`.

## Sommaire

1. [Démarrage rapide](#1-démarrage-rapide)
2. [Les rôles et leurs permissions](#2-les-rôles-et-leurs-permissions)
3. [Connexion et choix du profil](#3-connexion-et-choix-du-profil)
4. [Autoriser l'accès aux données OneDrive](#4-autoriser-laccès-aux-données-onedrive)
5. [Le dossier OneDrive (rôle de l'Administrateur)](#5-le-dossier-onedrive-rôle-de-ladministrateur)
6. [Créer et suivre un projet](#6-créer-et-suivre-un-projet)
7. [Tâches, jalons et dépendances](#7-tâches-jalons-et-dépendances)
8. [Gantt, Kanban, calendrier et autres vues](#8-gantt-kanban-calendrier-et-autres-vues)
9. [Risques, décisions et demandes de changement](#9-risques-décisions-et-demandes-de-changement)
10. [Ressources et charge](#10-ressources-et-charge)
11. [Le portefeuille](#11-le-portefeuille)
12. [Rapports et exports](#12-rapports-et-exports)
13. [Paramétrage](#13-paramétrage)
14. [Résoudre les problèmes fréquents](#14-résoudre-les-problèmes-fréquents)
15. [Documentation projet](#15-documentation-projet)
16. [Communication projet](#16-communication-projet)
17. [Météo projet et PowerPoint](#17-météo-projet-et-powerpoint)
18. [Boîte à outils méthodologique](#18-boîte-à-outils-méthodologique)
19. [Navigation, recherche et notifications](#19-navigation-recherche-et-notifications)

**Comment lire les permissions.** Chaque procédure indique « **Qui peut ?** » : le ou les profils autorisés. Un profil supérieur a toujours les droits des profils inférieurs (Administrateur ⊃ Gestionnaire ⊃ Utilisateur).

---

## 1. Démarrage rapide

ProjetFlow est une application qui s'ouvre dans votre navigateur (**Microsoft Edge ou Google Chrome**). Il n'y a rien à installer et pas de serveur : les données sont des fichiers dans un dossier OneDrive de votre poste, partagé avec votre équipe.

**En 5 étapes :**

1. **Ouvrez** le fichier `projetflow.html` fourni par votre organisation (double-clic ou lien).
2. **Choisissez votre profil** : bouton **Profil** en haut à droite. Sans rien faire, vous êtes **Utilisateur** (consultation). Pour créer ou modifier, choisissez **Gestionnaire** et connectez-vous (§ 3).
3. **Autorisez l'accès au dossier OneDrive** si la fenêtre « Accès aux données OneDrive » s'affiche (§ 4). Si le dossier n'a jamais été choisi sur ce poste, demandez à un Administrateur (§ 5).
4. Vérifiez l'indicateur en haut de page : **« À jour »** signifie que tout est prêt.
5. Cliquez sur **Projets** dans le menu : vous voyez la liste. Un Gestionnaire peut cliquer sur **Nouveau projet**.

> 🖼️ **CAPTURE À INSÉRER — `accueil.png`** : page d'accueil avec le menu, l'indicateur de synchronisation « À jour » et le bouton Profil.

**Ce que vous pouvez faire selon votre profil :**

| Je suis…       | Je peux…                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Utilisateur    | Consulter les projets, le planning, les risques, les décisions, le portefeuille et les rapports ; exporter                                   |
| Gestionnaire   | Tout ce qui précède, plus créer et modifier des projets, tâches, risques, décisions, demandes de changement, comités ; gérer le portefeuille |
| Administrateur | Tout ce qui précède, plus les comptes, le dossier de données, le paramétrage, la suppression de projets                                      |

---

## 2. Les rôles et leurs permissions

ProjetFlow connaît **trois profils**. Les droits sont fixés dans l'application ; aucun fichier de données ne peut les modifier.

| Action                                                                                                | Utilisateur |          Gestionnaire           | Administrateur |
| ----------------------------------------------------------------------------------------------------- | :---------: | :-----------------------------: | :------------: |
| Consulter projets, planning, risques, décisions, portefeuille, rapports                               |     ✅      |               ✅                |       ✅       |
| Exporter (CSV, JSON, PDF)                                                                             |     ✅      |               ✅                |       ✅       |
| Créer et modifier un projet, le dupliquer                                                             |      —      |               ✅                |       ✅       |
| Archiver un projet clôturé ou annulé                                                                  |      —      |               ✅                |       ✅       |
| Supprimer un projet                                                                                   |      —      |                —                |       ✅       |
| Gérer tâches, phases, jalons, dépendances, baseline                                                   |      —      |               ✅                |       ✅       |
| Ajouter une personne (ressource)                                                                      |      —      |               ✅                |       ✅       |
| Consulter la bibliothèque documentaire et les modèles de documents                                    |     ✅      |               ✅                |       ✅       |
| Créer un document, demander une revue, valider, publier, gérer les modèles de documents               |      —      |               ✅                |       ✅       |
| Supprimer logiquement un document, régler le module Documents                                         |      —      |                —                |       ✅       |
| Consulter la communication d'un projet (communications, plan, réunions, notifications reçues)         |     ✅      |               ✅                |       ✅       |
| Créer, valider et diffuser une communication, gérer parties prenantes, réunions et modèles de message |      —      |               ✅                |       ✅       |
| Régler les notifications et les réglages de la communication                                          |      —      |                —                |       ✅       |
| Consulter la météo d'un projet, son historique, les modèles et le journal des présentations           |     ✅      |               ✅                |       ✅       |
| Créer, valider une météo ; générer un PowerPoint ; créer ou dupliquer un modèle de présentation       |      —      |               ✅                |       ✅       |
| Supprimer un modèle de présentation, régler les règles de la météo                                    |      —      |                —                |       ✅       |
| Gérer risques, opportunités et actions                                                                |      —      |               ✅                |       ✅       |
| Créer, modifier une décision ou une demande de changement                                             |      —      |               ✅                |       ✅       |
| Prendre une décision (approuver, rejeter, reporter)                                                   |      —      |               ✅                |       ✅       |
| Acquitter une alerte                                                                                  |      —      |               ✅                |       ✅       |
| Lire l'historique d'un projet et de la gouvernance                                                    |      —      |               ✅                |       ✅       |
| Gérer le portefeuille (portefeuilles, programmes, rattachements, scores, filtres enregistrés)         |      —      |               ✅                |       ✅       |
| Gérer les modèles de projet et les listes de valeurs                                                  |      —      | si l'Administrateur l'a accordé |       ✅       |
| Gérer les champs personnalisés, workflows, réglages, modules                                          |      —      |                —                |       ✅       |
| Gérer les comptes utilisateurs                                                                        |      —      |                —                |       ✅       |
| Choisir le dossier OneDrive                                                                           |      —      |                —                |       ✅       |

**Deux règles à connaître :**

- **Projets réservés.** Un projet dont la visibilité est « Gestionnaires et administrateurs » est **invisible** pour le profil Utilisateur.
- **Les profils organisent l'usage, ils ne protègent pas les données.** Ce sont les **droits de partage du dossier OneDrive** qui décident qui peut lire ou modifier les fichiers. Un Utilisateur qui peut écrire dans le dossier OneDrive pourrait modifier les fichiers sans passer par l'application. Voir le [guide de l'Administrateur](admin-guide.md#7-sécurité-et-partage-du-dossier).

Quand une action n'est pas autorisée, l'application affiche **« Action non autorisée pour votre profil. »** ; pour une page : **« Accès refusé : vos droits ne permettent pas d'ouvrir cette page. »** et vous revenez à l'accueil.

---

## 3. Connexion et choix du profil

### Choisir un profil

**Qui peut ?** Tout le monde. Le profil **Utilisateur** n'a pas de mot de passe ; **Gestionnaire** et **Administrateur** exigent un compte.

1. Cliquez sur **Profil** (en haut à droite). Un menu propose **Utilisateur**, **Gestionnaire**, **Administrateur**.
2. Choisissez **Gestionnaire** (ou **Administrateur**).
3. Dans la fenêtre **Se connecter**, saisissez votre **Identifiant** et votre **Mot de passe**, puis cliquez sur **Se connecter**.

> 🖼️ **CAPTURE À INSÉRER — `menu-profil.png`** : menu Profil ouvert avec les trois profils, et `fenetre-connexion.png` : fenêtre « Se connecter ».

Le menu est utilisable au clavier : flèches haut/bas, **Entrée** pour choisir, **Échap** pour fermer.

### Première connexion avec un mot de passe temporaire

Un Administrateur vous remet un **mot de passe temporaire** (il expire sous 24 heures).

1. Connectez-vous avec ce mot de passe.
2. La fenêtre **Nouveau mot de passe** s'ouvre et ne peut pas être fermée. Saisissez le **Mot de passe actuel** (le temporaire), le **Nouveau mot de passe** (12 caractères minimum, différent de l'identifiant) et sa confirmation.
3. Cliquez sur **Enregistrer** : « Mot de passe modifié. »

### Changer mon mot de passe, me déconnecter

**Qui peut ?** Gestionnaire, Administrateur (une fois connectés).

- Menu **Profil** → **Changer mon mot de passe**.
- Menu **Profil** → **Se déconnecter** : vous repassez en profil Utilisateur.

### Sécurité de la session

- La session **expire après 30 minutes d'inactivité** ou **8 heures** au total (valeurs par défaut, réglables par l'Administrateur). Message : « Votre session a expiré. Reconnectez-vous. »
- Après **5 échecs** de connexion, l'identifiant est bloqué temporairement (30 s, puis 1 min, 5 min, 15 min, 1 h). Message : « Trop de tentatives. Réessayez dans … ».
- Les comptes sont enregistrés **dans le navigateur du poste** : un compte créé sur un poste n'existe pas automatiquement sur un autre (voir [FAQ](faq.md)).

---

## 4. Autoriser l'accès aux données OneDrive

Le navigateur doit avoir votre autorisation pour lire et écrire dans le dossier OneDrive. À l'ouverture de l'application, si un dossier est déjà connu sur ce poste, la fenêtre **« Accès aux données OneDrive »** s'affiche :

> L'application doit accéder au dossier OneDrive afin de lire et enregistrer les données de gestion de projets. Souhaitez-vous autoriser cet accès ?

| Bouton                           | Effet                                            |
| -------------------------------- | ------------------------------------------------ |
| **Autoriser**                    | Valable pour la session du navigateur            |
| **Autoriser une seule fois**     | Valable pour ce chargement seulement             |
| **Mémoriser cette autorisation** | La fenêtre ne s'affiche plus sur ce poste        |
| **Refuser**                      | Mode local : aucune lecture ni écriture OneDrive |

> 🖼️ **CAPTURE À INSÉRER — `consentement-onedrive.png`** : fenêtre d'accès aux données.

**Qui peut ?** Tous les profils.

**Lire l'indicateur de synchronisation** (en haut de page) :

| Texte                                   | Signification                                                                                | Que faire ?                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **À jour**                              | Le dossier est lisible et inscriptible                                                       | Rien                                                                       |
| **Synchronisation…**                    | Une écriture est en cours                                                                    | Patienter                                                                  |
| **Hors ligne · n en attente**           | Le dossier est indisponible ; vos modifications sont **gardées** et seront écrites au retour | Patienter, ou cliquer sur l'indicateur puis **Synchroniser maintenant**    |
| **Autorisation requise · n en attente** | Le navigateur a retiré l'autorisation                                                        | Cliquer sur l'indicateur puis réautoriser (« Réactiver l'accès OneDrive ») |
| **Lecture seule**                       | Le dossier est partagé en lecture seule                                                      | Consultation possible ; demander les droits de modification si besoin      |
| **Conflit à résoudre**                  | Deux personnes ont modifié la même donnée                                                    | Voir [§ 14](#14-résoudre-les-problèmes-fréquents)                          |
| **Erreur de synchronisation**           | Un fichier est illisible ou invalide                                                         | Voir [§ 14](#14-résoudre-les-problèmes-fréquents)                          |
| **OneDrive non configuré**              | Aucun dossier choisi sur ce poste                                                            | Demander à un Administrateur (§ 5)                                         |
| **Accès OneDrive à autoriser**          | Le consentement est attendu                                                                  | Répondre à la fenêtre ci-dessus                                            |
| **Mode local (OneDrive refusé)**        | Vous avez refusé l'accès                                                                     | Recharger la page et autoriser                                             |
| **OneDrive indisponible (navigateur)**  | Navigateur incompatible                                                                      | Utiliser Microsoft Edge ou Google Chrome                                   |

> ⚠️ **Important.** L'indicateur décrit l'accès au **dossier local**. Il ne dit pas si OneDrive a déjà envoyé les fichiers dans le nuage : regardez l'icône OneDrive de votre système pour cela. Pour de meilleures performances, configurez le dossier de données en **« Toujours conserver sur cet appareil »**.

---

## 5. Le dossier OneDrive (rôle de l'Administrateur)

Le choix du dossier est réservé à l'**Administrateur** et se fait **une fois par navigateur**. La procédure détaillée est dans le [guide de l'Administrateur, § 3](admin-guide.md#3-choisir-le-dossier-onedrive). Si vous n'êtes pas Administrateur et que l'indicateur affiche **« OneDrive non configuré »**, demandez-lui de l'effectuer sur votre poste.

---

## 6. Créer et suivre un projet

### Créer un projet

**Qui peut ?** Gestionnaire, Administrateur.

1. Menu **Projets** → bouton **Nouveau projet**.
2. Remplissez le formulaire. Les champs obligatoires sont : **Code**, **Nom du projet**, **Statut**, **Priorité** et **Chef de projet**.

| Section   | Champs                                                                                                                                                                |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identité  | Code (2 à 32 caractères : lettres, chiffres, point, tiret, souligné, sans espace ; unique ; suggestion automatique), Nom du projet (120 caractères max.), Description |
| Pilotage  | Statut, Phase (Démarrage, Initialisation, Réalisation, Clôture), Priorité (Faible, Moyenne, Haute, Critique), Santé (Vert, Orange, Rouge), Avancement (%), Visibilité |
| Personnes | Chef de projet, Sponsor, membres de l'équipe (**Ajouter un membre**, avec un rôle) ; **Ajouter une personne** crée une personne qui n'existe pas encore               |
| Dates     | Début prévu, Fin prévue, Début réel, Fin réelle                                                                                                                       |
| Budget    | Devise (3 lettres, ex. EUR), montants prévu, engagé, consommé (ex. `12 500,00`)                                                                                       |
| Cadrage   | Objectifs, Bénéfices attendus, Périmètre, Exclusions, Livrables, Critères d'acceptation (un élément par ligne)                                                        |

3. Cliquez sur **Créer le projet**. La fiche du projet s'ouvre.

> 🖼️ **CAPTURE À INSÉRER — `formulaire-projet.png`** : formulaire « Nouveau projet » avec les sections.

**Ajouter une personne.** Bouton **Ajouter une personne** → saisir le **Nom affiché** (et une **Fonction**, facultative) → **Ajouter**. **Qui peut ?** Gestionnaire, Administrateur.

**Visibilité.** « Tous les profils » ou « Gestionnaires et administrateurs » : un projet réservé est invisible pour un Utilisateur.

**Autres façons de créer un projet** : **Dupliquer** depuis la fiche d'un projet, ou **Créer un projet** depuis un **modèle** (menu **Modèles de projet**, § 13).

### Messages d'erreur fréquents du formulaire

| Message                                                                                           | Cause et solution                             |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Ce champ est obligatoire.                                                                         | Renseigner le champ signalé                   |
| Ce code est déjà utilisé par un autre projet.                                                     | Choisir un autre code                         |
| Le code doit comporter 2 à 32 caractères (lettres, chiffres, point, tiret, souligné) sans espace. | Corriger le code                              |
| Date invalide : format attendu AAAA-MM-JJ.                                                        | Utiliser le sélecteur de date                 |
| La date de fin ne peut pas être antérieure à la date de début.                                    | Corriger l'ordre des dates                    |
| Tous les montants d'un projet doivent être dans la même devise.                                   | Utiliser une seule devise                     |
| L'avancement doit être un entier de 0 à 100.                                                      | Saisir un entier                              |
| Chef de projet introuvable.                                                                       | Choisir une personne de la liste ou l'ajouter |

### Suivre un projet : la fiche à onglets

Menu **Projets** → cliquer sur un projet. La fiche a **treize onglets** (dont **Communication**, **Météo** et **Méthodes** si les modules sont activés) :

| Onglet         | Contenu                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Synthèse**   | Indicateurs (statut, avancement, échéance, budget prévu / engagé / consommé, écart), **cycle de vie**, boutons d'action |
| **Cadrage**    | Objectifs, bénéfices, périmètre, exclusions, livrables, critères d'acceptation                                          |
| **Planning**   | Liens vers Gantt, Kanban, PERT, Calendrier, Tableau, Baseline ; phases et jalons                                        |
| **Tâches**     | Liste des tâches du projet                                                                                              |
| **Budget**     | Prévu, engagé, consommé, écart, reste à consommer                                                                       |
| **Risques**    | Liens vers le registre, la matrice et le plan d'actions ; liste des risques                                             |
| **Équipe**     | Chef de projet, sponsor, membres et rôles                                                                               |
| **Documents**  | Documents rattachés au projet (créés par un modèle) ; lecture seule                                                     |
| **Décisions**  | Liens vers le registre des décisions, les demandes de changement et les comités                                         |
| **Historique** | Journal des modifications du projet                                                                                     |

> 🖼️ **CAPTURE À INSÉRER — `fiche-projet.png`** : fiche projet, onglet Synthèse.

**Boutons de la fiche :**

| Bouton        | Qui peut ?                   | Remarque                                                                                                       |
| ------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Modifier**  | Gestionnaire, Administrateur | Ouvre le formulaire                                                                                            |
| **Dupliquer** | Gestionnaire, Administrateur | Crée une copie                                                                                                 |
| **Archiver**  | Gestionnaire, Administrateur | Seulement pour un projet **clôturé ou annulé** ; il devient non modifiable et disparaît de la liste par défaut |
| **Supprimer** | Administrateur               | Suppression **logique** : le projet disparaît des listes, l'historique est conservé                            |

Un projet **archivé** n'est plus modifiable : « Un projet archivé n'est plus modifiable. »

**Changer le statut — cycle de vie.** Le bloc **Cycle de vie** (onglet Synthèse) affiche l'étape et les transitions possibles. **Qui peut ?** Gestionnaire, Administrateur.

- Sans cycle de vie activé par l'Administrateur, les statuts sont **libres** (champ **Statut** du formulaire).
- Avec un cycle de vie, utilisez **Passer à ce statut**. Une transition peut exiger un **motif**, ou une **approbation** : cliquez sur **Demander l'approbation** ; le statut devient « Approbation en attente » jusqu'à la décision (voir [guide de l'Administrateur, § 6](admin-guide.md#6-workflows-cycle-de-vie-et-approbations)). Une transition réservée à un autre profil affiche « (non autorisé pour votre profil) ».

Statuts disponibles par défaut : Idée, Étude, Validation, Lancé, En cours, En pause, En risque, Clôturé, Annulé, Archivé.

### Retrouver un projet : liste, recherche, filtres

**Qui peut ?** Tous les profils (hors projets réservés pour un Utilisateur).

- Menu **Projets** : affichage **Liste** ou **Cartes**, bouton **Afficher plus** pour la suite.
- **Rechercher** (nom, code, description), **Chef de projet**, **Trier par** / **Ordre**.
- **Plus de filtres** : **Statut**, **Priorité**, **Période prévue**, **Budget prévu** (minimum, maximum), **En retard seulement**, **Inclure les projets archivés**. **Réinitialiser** efface les filtres.
- **Tableau de bord** : indicateurs de l'ensemble des projets visibles.
- **Exporter en CSV** / **Exporter en JSON** : exporte la liste filtrée (**Qui peut ?** tous les profils).

---

## 7. Tâches, jalons et dépendances

**Qui peut ?** Créer, modifier, supprimer : Gestionnaire, Administrateur. Consulter : tous. Le module **Planning** doit être activé (Administrateur, § 13) ; un projet **archivé** n'est pas modifiable.

Ouvrez la fiche d'un projet → onglet **Planning** → vue **Tableau** (ou toute autre vue).

### Créer une tâche

1. Bouton **Nouvelle tâche**.
2. Renseignez :
   - **Nom** (obligatoire, 120 caractères max.) ;
   - **Durée (jours ouvrés)** : entier de 1 au maximum autorisé ;
   - **Phase**, **Responsable**, **Statut**, **Priorité**, **Avancement (%)**, **Étiquettes** (séparées par des virgules, 10 maximum, 30 caractères chacune) ;
   - **Mode** : **Automatique (calculée)** (les dates se calculent d'après les dépendances) ou **Manuelle (dates fixes)** (renseigner **Début (mode manuel)**, obligatoire dans ce mode) ;
   - **Contrainte** : **Dès que possible**, **Début au plus tôt le…**, **Fin au plus tard le…**, **Début impératif le…** (avec **Date de la contrainte**).
3. Enregistrez : « Tâche créée. »

> 🖼️ **CAPTURE À INSÉRER — `nouvelle-tache.png`** : fenêtre « Nouvelle tâche ».

Les dates sont calculées en **jours ouvrés** (du lundi au vendredi par défaut, hors jours fériés définis par l'Administrateur).

### Créer une phase

Bouton **Nouvelle phase** → **Nom de la phase**. Une phase regroupe des tâches : ses dates et son avancement suivent ses tâches (« Une phase suit ses tâches : modifiez ses tâches »). Une phase ne peut pas avoir de dépendances.

### Créer un jalon

Bouton **Nouveau jalon** → **Nom**, **Mode** (**Automatique (calculé)** ou **Manuel (date fixe)**), **Date (mode manuel)** (obligatoire en mode manuel), **Phase**, **Responsable**, **Statut**. Un jalon automatique se place après ses tâches précédentes.

### Ajouter des dépendances

Dans la fenêtre d'une tâche ou d'un jalon, section **Dépendances (prédécesseurs)** → **Ajouter une dépendance** :

| Type                   | Signification                                                          |
| ---------------------- | ---------------------------------------------------------------------- |
| **FS — Fin → Début**   | La tâche commence quand son prédécesseur est terminé (le plus courant) |
| **SS — Début → Début** | Elles commencent ensemble                                              |
| **FF — Fin → Fin**     | Elles se terminent ensemble                                            |
| **SF — Début → Fin**   | La fin dépend du début du prédécesseur                                 |

Le champ de **décalage** est en jours ouvrés : une valeur **négative** crée une avance. Retirez une dépendance avec **Retirer**.

**Messages d'erreur fréquents :**

| Message                                                          | Solution                                      |
| ---------------------------------------------------------------- | --------------------------------------------- |
| Dépendance circulaire : A → B → A.                               | Retirer une dépendance du cycle               |
| « X » ne peut pas dépendre d'elle-même.                          | Choisir un autre prédécesseur                 |
| « X » a plusieurs dépendances vers la même tâche.                | Supprimer le doublon                          |
| « X » dépend de « Y », qui est supprimée.                        | Retirer la dépendance                         |
| Le début est obligatoire pour une tâche en mode manuel.          | Saisir le début ou passer en mode automatique |
| La durée doit être un nombre entier de jours ouvrés              | Saisir un entier ≥ 1                          |
| Une phase n'a pas de dépendances : elles portent sur ses tâches. | Mettre les dépendances sur les tâches         |

### Modifier, dupliquer, supprimer

Vue **Tableau** → colonne **Actions** : **Modifier**, **Dupliquer**, **Supprimer** (suppression logique ; les dépendances qui pointaient vers l'élément sont retirées et le planning est recalculé ; **Motif** facultatif).

### Recalculer et figer le planning

- **Recalculer le planning** : relance le calcul des dates.
- **Définir une baseline** : enregistre une photo du planning (**Nom de la baseline**). La vue **Baseline** compare ensuite **Fin prévue**, **Fin actuelle**, **Écart de fin**, **Prévu / Réalisé / Restant** avec les états En retard, En avance, Conforme, Ajoutée, Supprimée.

La vue **Tableau** affiche aussi les **anomalies** détectées (« Aucune anomalie détectée. » si tout va bien) et la **Marge** de chaque élément.

---

## 8. Gantt, Kanban, calendrier et autres vues

Ouvrez un projet → onglet **Planning**, puis choisissez la vue : **Gantt**, **Kanban**, **PERT**, **Calendrier**, **Tableau**, **Baseline**.

### Gantt

- **Échelle** : Jour, Semaine, Mois, Trimestre. **Zoom −** / **Zoom +** (×0,5 à ×4).
- **Légende** : barre pleine = avancement ; contour épais et mention **CP** = chemin critique ; losange = jalon.
- **Modifier (Gestionnaire, Administrateur)** : glissez une barre pour la **déplacer**, sa poignée pour changer la **durée** (« Dates modifiées : les successeurs ont été replanifiés. »). **Au clavier** : placez-vous sur une barre avec **Tab**, **flèches** pour déplacer, **Maj + flèches** pour changer la durée, **Entrée** pour valider, **Échap** pour annuler. Pour un Utilisateur : « Lecture seule. »
- Les phases ne se déplacent pas directement : modifiez leurs tâches.

> 🖼️ **CAPTURE À INSÉRER — `gantt.png`** : vue Gantt avec chemin critique et jalons.

### Kanban

- Une **colonne par statut de tâche** (par défaut : À faire, En cours, En revue, Terminé) avec un compteur et une éventuelle **limite WIP** (« / n » ; « limite de n dépassée »).
- **Déplacer une carte** (Gestionnaire, Administrateur) : par **glisser-déposer**, ou, au clavier, avec la liste **« Déplacer « … » vers une autre colonne »** de la carte. Dépasser la limite WIP affiche un avertissement mais ne bloque pas.
- Seules les **tâches** se déplacent (pas les phases ni les jalons). Les colonnes se paramètrent dans **Réglages du planning** (Administrateur, § 13).
- Filtres cumulables : responsable, statut, priorité, phase.

### Calendrier

Vue mensuelle : échéances des tâches et jalons par jour. Boutons **Mois précédent**, **Aujourd'hui**, **Mois suivant**.

### PERT

Diagramme en réseau : chaque nœud indique la durée, les dates au plus tôt et au plus tard et la **marge totale** ; le **chemin critique** est en trait épais (mention « CRITIQUE »). Si le planning contient une dépendance circulaire : « Le diagramme PERT est indisponible : le planning contient une dépendance circulaire. »

---

## 9. Risques, décisions et demandes de changement

Ces écrans sont dans la fiche du projet : onglets **Risques** et **Décisions**, ou directement par la barre **Écrans de gouvernance** : **Risques**, **Matrice**, **Actions**, **Décisions**, **Changements**, **Comités de pilotage**, **Historique**. Le module **Gouvernance** doit être activé (Administrateur).

### Risques et opportunités

**Qui peut ?** Gérer : Gestionnaire, Administrateur. Consulter : tous.

1. Écran **Risques** → **Nouveau risque**.
2. Renseignez : **Type** (**Risque** ou **Opportunité**), **Titre** (obligatoire, 120 caractères max.), **Description**, **Probabilité**, **Impact**, **Stratégie de réponse**, **Plan de réponse**, **Responsable**, **Prochaine revue**.
   - Risque : stratégies **Éviter**, **Réduire**, **Transférer**, **Accepter**. Opportunité : **Exploiter**, **Partager**, **Accepter**.
3. Enregistrez. La **criticité = probabilité × impact** est calculée et classée : par défaut **Faible** (dès 1), **Moyen** (dès 5), **Élevé** (dès 10), **Critique** (dès 15) sur des échelles de 1 à 5. L'Administrateur peut changer ces échelles et seuils.

Sur chaque risque : **Modifier**, **Ajouter une action**, **Clore** (**motif de clôture obligatoire**, le risque reste consultable), **Rouvrir** (motif obligatoire), **Supprimer** (journalisé).

- **Actions** : titre, **responsable** et **échéance** sont obligatoires ; statuts À faire, En cours, Terminée, Annulée. Écran **Actions** : toutes les actions du projet.
- **Matrice** : grille probabilité × impact avec les risques placés dans leur case.

> 🖼️ **CAPTURE À INSÉRER — `matrice-risques.png`** : écran Matrice avec un risque critique.

| Message                                                                           | Solution                          |
| --------------------------------------------------------------------------------- | --------------------------------- |
| Le titre est obligatoire (120 caractères maximum).                                | Saisir un titre                   |
| Le motif de clôture est obligatoire.                                              | Renseigner le motif en clôturant  |
| Le responsable de l'action est obligatoire. / La date d'échéance est obligatoire. | Compléter l'action                |
| Stratégie incompatible avec ce type.                                              | Choisir une stratégie du bon type |

### Alertes

Menu **Alertes** (module Gouvernance). Types : risque critique, revue de risque dépassée, action en retard ou à échéance proche, décision en attente ou reportée à examiner, demande de changement en attente, dépassement budgétaire, projet en retard ou à échéance proche, avancement en retard, tâches en retard.

**Acquitter une alerte** (**Qui peut ?** Gestionnaire, Administrateur) : bouton **Acquitter** → saisir le **Motif** (obligatoire). L'acquittement est partagé avec tous les postes et journalisé ; **l'alerte réapparaît si la situation s'aggrave**.

### Décisions

**Qui peut ?** Créer et modifier : Gestionnaire, Administrateur. **Décider** : Gestionnaire, Administrateur.

1. Écran **Décisions** → **Nouvelle décision** : **Sujet** (obligatoire), **Contexte**, **Options**.
2. Quand la décision est prise : **Décider** → **Issue** (**Approuvée**, **Rejetée**, **Reportée**), **Décision prise**, **Décideur**, **Option retenue**, **Reportée jusqu'au** (obligatoire si reportée).
3. Une décision **approuvée ou rejetée** est **figée** (badge « Figée ») : elle ne se modifie plus. Pour revenir dessus : **Nouvelle version** (une nouvelle décision en attente est créée, la précédente reste intacte, badge « Remplacée »). **Historique des versions** liste les versions.

| Message                                    | Solution                         |
| ------------------------------------------ | -------------------------------- |
| Le décideur est obligatoire.               | Choisir le décideur              |
| La décision prise doit être renseignée.    | Saisir le texte de la décision   |
| La nouvelle date d'examen est obligatoire. | Renseigner « Reportée jusqu'au » |

### Demandes de changement

**Qui peut ?** Créer, modifier, soumettre, évaluer : Gestionnaire, Administrateur. **Décider** : Gestionnaire, Administrateur.

1. Écran **Changements** → **Nouvelle demande de changement** : **Titre** (obligatoire), **Description du changement**, **Justification**, **Demandeur**. Statut : **Brouillon**.
2. **Soumettre** → statut **Soumise**.
3. **Évaluer l'impact** : cinq dimensions — **Périmètre**, **Planning** (jours de décalage), **Budget** (surcoût, négatif = économie ; devise), **Risques**, **Qualité** — chacune avec un niveau et une description. L'évaluation doit être **complète**. Le statut devient **Évaluée**.
4. **Décider** (demande évaluée ou reportée) : **Issue** (**Approuvée**, **Rejetée**, **Reportée**), **Décision prise**, **Décideur**.
5. **Annuler la demande** est possible tant qu'elle n'est pas clôturée.

Une demande **approuvée, rejetée ou annulée** est clôturée : « Cette demande est clôturée : elle n'est plus modifiable. » Une action hors séquence affiche « Action impossible depuis le statut « … ». »

### Comités de pilotage

**Qui peut ?** Gérer : Gestionnaire, Administrateur.

1. Écran **Comités de pilotage** → **Nouveau comité** : **Titre**, **Date** (obligatoires), **Lieu**, **Ordre du jour** (un point par ligne), **Participants**, **Pièces jointes (références)** (une par ligne : `Nom | https://lien`, aucun fichier n'est copié), **Compte rendu**.
2. Sur le comité : **Modifier**, **Point à décider** (crée une décision liée), **Ajouter une action**, **Clore** (**compte rendu obligatoire** ; un comité clos n'est plus modifiable), **Supprimer**.
3. Seuls les liens **http ou https** sont acceptés ; « Lien invalide (http ou https). » sinon.

### Historique

Écran **Historique** : journal des actions de gouvernance du projet. **Qui peut ?** Gestionnaire, Administrateur (« réservé aux Gestionnaires » pour un Utilisateur).

---

## 10. Ressources et charge

Une **ressource** est une personne que l'on peut désigner comme chef de projet, sponsor, membre d'équipe, responsable d'une tâche, d'un risque ou d'une décision.

**Créer une ressource.** **Qui peut ?** Gestionnaire, Administrateur. Dans le formulaire de projet : **Ajouter une personne** → **Nom affiché** (+ **Fonction** facultative) → **Ajouter**. La personne est ensuite disponible partout.

**Constituer l'équipe d'un projet.** Formulaire du projet, section **Personnes** → **Ajouter un membre** → choisir la personne et saisir son **rôle**. Une personne ne peut figurer qu'une fois (« Cette personne est déjà dans l'équipe. »).

**Voir la charge.** **Qui peut ?** Tous les profils. Menu **Portefeuille** → **Tableau de bord** → carte **Charge des ressources** :

| Colonne               | Calcul                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------- |
| **Jours restants**    | Somme, pour les tâches **ouvertes** assignées à la personne, de la durée × (1 − avancement) |
| **Projets**           | Nombre de projets concernés                                                                 |
| **Charge / capacité** | Pourcentage de la **capacité**, avec la mention **(surcharge)** au-delà de 100 %            |

La capacité est de **4 semaines** : jours ouvrés par semaine (5 par défaut) × 4, soit **20 jours**. L'Administrateur change les jours ouvrés dans **Paramétrage**. L'indicateur **Ressources en surcharge** résume la situation.

> **Limites actuelles.** La charge se calcule sur les tâches **assignées** ; il n'y a pas de capacité individuelle par personne, ni de planning de congés, ni d'écran de modification ou de suppression d'une ressource.

---

## 11. Le portefeuille

Menu **Portefeuille**. Six entrées (barre **Écrans du portefeuille**) : **Tableau de bord**, **Portefeuilles**, **Priorisation**, **Cartographie**, **Rapports**, **Centre d'export**. Les indicateurs sont **calculés** à partir des projets que votre profil peut voir.

### Tableau de bord exécutif

**Qui peut ?** Tous les profils (consultation).

- **Filtres** : Rechercher, Portefeuille, Programme, Direction, Année, Responsable, Niveau de risque, Objectif stratégique, Statuts ; **Appliquer les filtres** / **Réinitialiser**.
- **Vues enregistrées** : **Enregistrer ce filtre** (nom, option **Partager avec les autres profils**) — **Qui peut ?** Gestionnaire, Administrateur.
- **Indicateurs** : projets, budget total (prévu, engagé, consommé, restant), écart de budget, avancement moyen pondéré, projets en retard, projets à risque, risques critiques, décisions en attente, réalisation des jalons, valeur stratégique, ressources en surcharge.
- **Projets par statut**, **Regrouper par** (tableau par groupe), **Charge des ressources** (§ 10).
- **Comparaison entre périodes** : **Figer la situation actuelle** (**Nom de la situation** ; **Qui peut ?** Gestionnaire, Administrateur) enregistre les indicateurs, puis **Comparer la situation actuelle à : …** affiche la **Variation**.

> 🖼️ **CAPTURE À INSÉRER — `portefeuille-tableau-de-bord.png`** : tableau de bord exécutif.

### Portefeuilles, programmes, initiatives

Écran **Portefeuilles**.

| Action                                                                                                                                            | Qui peut ?                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Consulter                                                                                                                                         | Tous                                                                        |
| **Nouveau portefeuille** (Nom, Responsable, Année, Description), **Nouveau programme**, **Nouvelle initiative**, supprimer un programme, archiver | Gestionnaire, Administrateur                                                |
| **Nouvelle direction**, **Nouvel objectif stratégique** (Libellé, **Poids (1 à 10)**), archiver ces référentiels                                  | **Administrateur seulement** (« Référentiels gérés par l'Administrateur. ») |

**Rattacher un projet** : ouvrir un portefeuille → **Rattacher un projet** → choisir **Projet**, **Programme**, **Initiative**, **Direction**, **Objectifs stratégiques** → enregistrer (« Projet rattaché. »). **Détacher** le retire. Le projet lui-même n'est pas modifié : le rattachement est un enregistrement séparé. **Qui peut ?** Gestionnaire, Administrateur.

### Priorisation

Écran **Priorisation** : classe les projets par un **score de 0 à 100** selon cinq critères : **Valeur stratégique**, **Complexité**, **Urgence** (saisis de 1 à 5) et **Risque**, **Budget** (**calculés**). La complexité, le risque et le budget comptent à l'envers (moins = mieux).

- **Poids des critères** : doivent totaliser **100** ; **Enregistrer les poids** (Gestionnaire, Administrateur).
- **Scores saisis** → **Modifier les scores** d'un projet (Gestionnaire, Administrateur). Un critère non saisi est traité de façon neutre et signalé.

### Cartographie

Écran **Cartographie** : projets regroupés (**Regrouper par**) avec leur statut et leur niveau de risque.

---

## 12. Rapports et exports

**Qui peut ?** Générer et exporter : **tous les profils**. Les exports ne portent que sur les projets que **votre profil** peut consulter. **Chaque export est enregistré dans le journal.**

### Générer un rapport

1. Menu **Rapports**.
2. Choisissez le **Type de rapport** : **Rapport d'avancement**, **Rapport de risques**, **Rapport budgétaire**, **Rapport de décisions**.
3. Affinez avec les **filtres** (Portefeuille, Programme, Direction, Année, Responsable, Niveau de risque, Objectif, Statuts) puis **Appliquer les filtres**.
4. Le rapport s'affiche à l'écran : indicateurs, tableaux et graphiques accessibles (titre, description et tableau équivalent).

### Exporter

- Boutons **Exporter en CSV (Excel)**, **Exporter en JSON**, **Exporter en PDF** sous le rapport. Message : « Export CSV généré (n ligne(s)). »
- **Centre d'export** (menu **Rapports** → **Centre d'export**) : une carte par type de rapport avec ses trois formats.
- **Liste des projets** : boutons **Exporter en CSV** / **Exporter en JSON** dans **Projets**.
- **CSV** : séparateur « ; », virgule décimale, UTF-8 avec BOM : s'ouvre directement dans Excel en français. Les cellules qui commenceraient par `=`, `+`, `-` ou `@` sont neutralisées contre l'injection de formules.
- **PDF** : produit par l'application elle-même.
- Le fichier est **téléchargé** dans le dossier de téléchargement du navigateur ; rien n'est écrit sur OneDrive.

> 🖼️ **CAPTURE À INSÉRER — `centre-export.png`** : Centre d'export.

---

## 13. Paramétrage

Le paramétrage est réservé à l'**Administrateur** (sauf deux droits que l'Administrateur peut accorder aux Gestionnaires : **modèles de projet** et **listes de valeurs**). Il est décrit en détail dans le [guide de l'Administrateur](admin-guide.md).

Ce qui change pour vous au quotidien :

- Des **champs personnalisés** peuvent apparaître dans les formulaires, listes, filtres et exports.
- Un **cycle de vie** peut limiter les changements de statut (motif ou approbation exigés).
- Des **modèles de projet** (menu **Modèles de projet**, visibles de tous) permettent de créer un projet prérempli : **Aperçu** puis **Créer un projet** (**Qui peut ?** Gestionnaire, Administrateur).
- Le nom, le logo et les couleurs de l'organisation peuvent être personnalisés.
- Certains modules (Planning, Gouvernance) peuvent être désactivés : message « Ce module a été désactivé par l'Administrateur. »

---

## 14. Résoudre les problèmes fréquents

### Connexion et droits

| Message ou symptôme                                                                     | Cause                                                     | Solution                                                                                                                  |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Identifiant ou mot de passe incorrect.                                                  | Saisie erronée, compte désactivé ou mauvais profil choisi | Vérifier l'identifiant (minuscules), le profil choisi dans le menu et le mot de passe ; sinon contacter un Administrateur |
| Trop de tentatives. Réessayez dans …                                                    | 5 échecs ou plus                                          | Attendre le délai indiqué (30 s à 1 h)                                                                                    |
| Votre session a expiré. Reconnectez-vous.                                               | Inactivité (30 min par défaut) ou durée maximale (8 h)    | Se reconnecter via le menu Profil                                                                                         |
| Vous devez d'abord changer votre mot de passe.                                          | Première connexion avec un mot de passe temporaire        | Saisir un nouveau mot de passe (12 caractères minimum)                                                                    |
| Le mot de passe temporaire a expiré. Demandez une réinitialisation à un administrateur. | Plus de 24 h depuis la création                           | Demander une réinitialisation (Administrateur)                                                                            |
| Le mot de passe doit contenir au moins 12 caractères.                                   | Mot de passe trop court                                   | Allonger le mot de passe                                                                                                  |
| Le mot de passe actuel est incorrect.                                                   | Mauvais mot de passe actuel lors du changement            | Ressaisir le mot de passe actuel                                                                                          |
| Action non autorisée pour votre profil.                                                 | Droit insuffisant                                         | Se connecter avec le bon profil, ou demander l'action à un Gestionnaire                                                   |
| Accès refusé : vos droits ne permettent pas d'ouvrir cette page.                        | Page réservée à un autre profil                           | Idem                                                                                                                      |
| Ce droit n'a pas été accordé aux Gestionnaires par l'Administrateur.                    | Modèles ou listes de valeurs : droit non ouvert           | Demander à l'Administrateur d'ouvrir le droit                                                                             |

### Données et synchronisation

| Message ou symptôme                                                                                                | Cause                                              | Solution                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Données indisponibles — Le dossier OneDrive n'est pas connecté sur ce poste : les projets ne peuvent pas être lus. | Aucun dossier choisi sur ce poste, ou accès refusé | Bouton **Voir l'état de la connexion OneDrive** ; demander à un Administrateur de choisir le dossier (§ 5)                                                      |
| Ce navigateur ne permet pas de choisir un dossier. Utilisez Microsoft Edge ou Google Chrome.                       | Navigateur incompatible (Firefox, Safari)          | Ouvrir l'application dans Edge ou Chrome                                                                                                                        |
| L'accès au dossier OneDrive n'est pas autorisé. Autorisez-le à nouveau.                                            | Le navigateur a retiré l'autorisation              | Cliquer sur l'indicateur → **Réactiver l'accès**                                                                                                                |
| Le dossier est en lecture seule : enregistrement impossible.                                                       | Dossier partagé en lecture seule                   | Demander les droits de modification au propriétaire du dossier, ou rester en consultation                                                                       |
| Fichier ou dossier introuvable.                                                                                    | Dossier déplacé ou renommé                         | Demander à un Administrateur de rechoisir le dossier                                                                                                            |
| Le fichier est utilisé (synchronisation OneDrive en cours ?). Nouvel essai automatique.                            | OneDrive utilise le fichier                        | Patienter : l'application réessaie                                                                                                                              |
| Fichier momentanément illisible (hors ligne ou pas encore téléchargé par OneDrive).                                | Fichier « à la demande » ou hors ligne             | Attendre la synchronisation ; configurer le dossier en « Toujours conserver sur cet appareil »                                                                  |
| Hors ligne · n en attente                                                                                          | Dossier indisponible                               | Vos modifications sont gardées ; elles partent au retour. Forcer : cliquer l'indicateur → **Synchroniser maintenant**                                           |
| Modification en attente : elle sera écrite sur OneDrive dès que l'accès sera rétabli.                              | Écriture impossible pour l'instant                 | Rien à faire, sauf rétablir l'accès                                                                                                                             |
| Le fichier « X » est illisible ou invalide : il n'a pas été modifié.                                               | Fichier tronqué ou modifié à la main               | L'application affiche « Dernière copie saine affichée. » et **n'écrase jamais** le fichier ; prévenir un Administrateur (restaurer une version depuis OneDrive) |
| Une erreur inattendue est survenue. Réessayer ou contactez un administrateur.                                      | Erreur non prévue                                  | Réessayer ; sinon signaler à l'Administrateur avec l'heure et l'action                                                                                          |
| Ce projet est introuvable ou vous n'y avez pas accès.                                                              | Projet supprimé, ou réservé aux Gestionnaires      | Vérifier le lien, demander l'accès                                                                                                                              |
| Un projet archivé n'est plus modifiable.                                                                           | Projet archivé                                     | Lecture seule ; contacter un Administrateur si besoin                                                                                                           |

### Résoudre un conflit de synchronisation

L'indicateur affiche **« Conflit à résoudre »** quand deux personnes ont modifié **la même donnée**. Rien n'est écrasé : votre version et la version distante sont conservées.

**Qui peut ?** Tout profil qui peut modifier des données.

1. Cliquez sur l'indicateur de synchronisation.
2. Dans le tableau des conflits, cliquez sur **Résoudre** (une ligne par fichier).
3. Deux cas :
   - **Les modifications ne se recoupent pas** : bouton **Fusionner**.
   - **Les mêmes données diffèrent** : pour chaque différence, choisissez la version à conserver, puis **Appliquer mes choix** ; ou **Tout garder : ma version** / **Tout garder : version distante**.
4. La version écartée reste **archivée** sur ce poste. L'indicateur repasse à **À jour**.

Si le message « Le fichier a encore changé : réexaminez le conflit. » apparaît, quelqu'un a modifié le fichier entre-temps : rouvrez le conflit. « Des conflits restent à résoudre. » signifie qu'il reste des lignes à traiter.

> 🖼️ **CAPTURE À INSÉRER — `conflit-resolution.png`** : fenêtre de résolution d'un conflit.

### Planning et formulaires

| Message ou symptôme                             | Solution                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Dépendance circulaire dans le planning.         | Retirer une dépendance du cycle (Tableau → Modifier)                          |
| Limite WIP dépassée dans cette colonne.         | Simple avertissement : la carte est tout de même déplacée                     |
| Seules les tâches se déplacent dans le Kanban.  | Déplacer les tâches, pas les phases ni les jalons                             |
| Ce champ est obligatoire.                       | Compléter le champ signalé (aussi pour les champs personnalisés obligatoires) |
| Ce module a été désactivé par l'Administrateur. | Demander sa réactivation si nécessaire                                        |

Pour tout autre cas, consultez la [FAQ](faq.md) ou contactez votre Administrateur.

---

## 15. Documentation projet

Menu **Documents** (module **Documents** activé par l'Administrateur). ProjetFlow garde la **fiche** de chaque document (titre, type, version, statut, liens, historique) ; le **fichier** reste dans OneDrive, SharePoint ou Teams, sauf ceux que vous **générez depuis un modèle** : ils sont écrits dans le dossier de données de l'application, sans jamais écraser un fichier existant.

> 🖼️ **CAPTURE À INSÉRER — `documents-bibliotheque.png`** : la bibliothèque documentaire (liste, filtres, compteur de résultats).

### Trouver un document

**Qui peut ?** Tous les profils. Écran **Bibliothèque** : recherche plein texte (titre, description, tags, mots-clés, texte indexé ; les accents sont ignorés), filtres cumulables (projet, type, catégorie, phase, statut, version, responsable, confidentialité, dates, étiquettes), tri, pagination, bascule **liste / grille**, **favoris** et documents récents (conservés sur votre poste uniquement). **Recherche avancée** ouvre les mêmes filtres en grand. Un Gestionnaire peut **exporter les métadonnées** en CSV ou JSON.

### Créer et faire vivre un document

**Qui peut ?** Gestionnaire, Administrateur.

1. **Nouveau document** (bibliothèque, ou onglet **Documents** d'un projet) : titre, projet, type et statut sont obligatoires ; le lien (SharePoint, Teams, URL http ou https) ou le nom du fichier sont facultatifs. L'empreinte (SHA-256) d'un fichier choisi est calculée sur votre poste : le fichier n'est envoyé nulle part.
2. Le document naît en **Brouillon**. Seul un brouillon est modifiable ; pendant l'édition, un **verrou** (30 minutes par défaut) empêche une autre personne de l'écraser.
3. Fiche du document : onglets **Détails**, **Versions**, **Revue et validation**, **Documents liés**, **Commentaires**, **Historique**.
4. **Demander une revue** : choisissez les relecteurs. Chacun répond (acceptée, refusée, à compléter). Toutes acceptées : le document passe **À valider**.
5. **Décision de validation** : le validateur approuve (le document est **Validé**, avec une **empreinte de signature** liée à la version) ou renvoie au brouillon avec un commentaire.
6. **Publier** : possible seulement après validation. Si l'Administrateur a autorisé la dérogation, un motif est exigé.
7. Pour modifier un document publié : **Nouvelle version** (motif obligatoire). Les versions se **comparent** et se **restaurent** (la restauration crée une nouvelle version, rien n'est effacé).
8. **Rendre obsolète**, **Archiver**, **Supprimer** (logique, Administrateur) : l'historique est toujours conservé. Un document dont la date d'expiration est passée s'affiche **(expiré)**.

### Générer un document depuis un modèle

**Qui peut ?** Consulter les modèles : tous. Créer ou modifier un modèle, importer les modèles standards : Gestionnaire, Administrateur.

Écran **Modèles** : **Importer les modèles standards** (10 modèles : charte projet, business case, plan de projet, plan de communication, compte rendu, rapport d'avancement, PV de décision, registre des risques, livrable, bilan de clôture), **Aperçu**, **Générer**, **Modifier**, **Dupliquer**, **Supprimer**. Un modèle utilise des variables fermées, par exemple `{{projet.nom}}`, `{{projet.sponsor}}`, `{{date.jour}}`, et des blocs `{{#risques}} … {{/risques}}`, `{{#decisions}}`, `{{#jalons}}` ; aucune autre expression n'est interprétée. **Générer** produit un fichier HTML, Markdown ou DOCX, enregistré dans `documents/<code du projet>/` du dossier de données, et crée la fiche en brouillon.

### Lier un document à un objet du projet

Onglet **Documents liés** : projet, phase, jalon, livrable, tâche, risque, décision, changement ou réunion. Depuis une carte de risque ou de décision, le lien **Documents liés** liste les documents rattachés. Un document sans lien est **orphelin** (voir l'écran **Diffusion et notifications**).

### Confidentialité, diffusion et notifications

Niveaux : public, interne, restreint, confidentiel. **Restreint** : Gestionnaires et Administrateurs ; **confidentiel** : Administrateurs et personnes impliquées dans le document. Attention : c'est une règle de l'application, pas une barrière technique ; le fichier lui-même doit être protégé dans OneDrive ou SharePoint.

Écran **Diffusion et notifications** : revues et validations qui vous attendent (votre compte doit être associé à une personne par un Administrateur), publications récentes avec **Diffuser** à de nouveaux destinataires, documents qui expirent bientôt, documents orphelins, documents consultés récemment **sur ce poste**.

---

## 16. Communication projet

Menu **Communication** (module **Communication** activé par l'Administrateur) et onglet **Communication** de la fiche projet. **ProjetFlow n'envoie rien** : pour une communication validée, il **prépare** la diffusion (lien de messagerie ou texte à copier) et **enregistre** qu'elle a eu lieu, après votre confirmation.

> 🖼️ **CAPTURE À INSÉRER — `communication-tableau-de-bord.png`** : tableau de bord de la communication (indicateurs, couverture).

### Plan de communication et parties prenantes

**Qui peut ?** Consulter : tous. Modifier : Gestionnaire, Administrateur.

- **Plan** : un par projet (objectifs, publics cibles, messages clés par audience, canaux, fréquence, responsable) et des **éléments planifiés**. **Créer la communication** transforme un élément en brouillon lié. Les indicateurs comptent les communications prévues, réalisées, en retard et en attente de validation.
- **Parties prenantes** : rôle, organisation, influence et intérêt (1 à 5), soutien, canal et fréquence préférés, référence de contact, consentement. **Engagement** (objectif et actions) et **Interaction** (historique). La **Matrice** place chaque personne dans un quadrant (gérer de près, tenir satisfait, tenir informé, surveiller) et fournit un tableau équivalent ; au clavier, les flèches passent d'une personne à l'autre. **Supprimer** exige un motif et conserve la fiche (suppression logique). Les coordonnées sont des références lisibles par toute personne qui accède au dossier OneDrive.

### Produire, valider et diffuser une communication

**Qui peut ?** Créer, soumettre, valider, programmer, diffuser : Gestionnaire, Administrateur.

1. **Nouvelle communication** : type, objet, audience, canal, date prévue, responsable, **validateur**, message, destinataires, pièces jointes (références). **Modèle de message** : choisir un modèle puis **Appliquer le modèle** (texte rempli avec les données du projet ; relisez-le).
2. **Soumettre à validation** (un validateur et un message sont nécessaires). Le validateur **valide** ou **refuse** (commentaire obligatoire). **L'auteur ne valide pas sa propre communication** : un Administrateur le peut avec un motif.
3. **Modifier** une communication en revue, validée ou programmée annule la validation : elle repasse en brouillon.
4. **Programmer** (date) ou **Préparer la diffusion** : cochez « Je confirme que ce contenu validé peut être diffusé ». Sans cette confirmation, rien n'est enregistré. L'application affiche ensuite **Ouvrir dans la messagerie** (e-mail) ou le **texte à copier** ; le message reste sous votre contrôle.
5. **Historique des diffusions** : qui, quand, mode et nombre de destinataires. **Archiver** une communication envoyée.

Un message est affiché **comme du texte** : aucune balise ni aucun script n'est interprété.

### Réunions et comptes rendus

**Qui peut ?** Consulter : tous. Créer et modifier : Gestionnaire, Administrateur.

**Nouvelle réunion** : titre, type, date et heure, **animateur** et **ordre du jour** obligatoires ; participants, absents, sujets, décisions, blocages. Onglet **Actions** : un **responsable** et une **échéance** sont obligatoires ; **Créer une tâche** l'ajoute au planning. Onglet **Décisions** : **Enregistrer dans la gouvernance**. Onglet **Compte rendu** : choisir un modèle, **Générer le compte rendu**, puis **Enregistrer dans la bibliothèque** pour en faire un document.

### Notifications

Menu **Communication → Notifications**. Les notifications sont adressées à votre rôle ou à votre personne ; « Marquer comme lue » est propre à votre poste. Pour un Gestionnaire ou un Administrateur, l'ouverture du centre évalue les règles (risque critique, retard, budget, décision en attente, document à valider, action en retard). L'Administrateur règle chaque déclencheur (onglet **Règles de déclenchement**). Les envois par e-mail ou Teams restent **à envoyer** tant que vous ne les avez pas confirmés ; le canal webhook n'est pas disponible.

---

## 17. Météo projet et PowerPoint

Menu **Météo projet** (module **Météo** activé par l'Administrateur) et onglet **Météo** de la fiche projet. La météo évalue neuf dimensions (planning, budget, périmètre, qualité, risques, ressources, parties prenantes, décisions, communication) et en déduit un statut global. Les statuts sont affichés avec une **forme et un libellé** : cercle (vert), triangle (orange), carré (rouge). Elle **ne modifie jamais** les données du projet.

> 🖼️ **CAPTURE À INSÉRER — `meteo-tableau-de-bord.png`** : tableau de bord météo (carte globale, cartes par dimension, indicateurs).

### Lire la météo

**Qui peut ?** Tous les profils. Le **tableau de bord** montre la carte globale (statut, tendance, message clé, dérogation éventuelle), une carte par dimension, les indicateurs clés (avancement, budget, échéance, risques, décisions, actions), le graphique d'évolution (avec son tableau équivalent), la comparaison avec la période précédente, les points d'attention, les décisions demandées et les prochaines étapes. **Historique** : graphique, matrice dimensions × périodes et liste comparée.

### Créer ou mettre à jour une météo

**Qui peut ?** Gestionnaire, Administrateur.

1. **Mettre à jour la météo** : indiquez la période (début et fin). Les statuts sont **calculés à partir des données réelles du projet** et expliqués ; **périmètre** et **qualité** sont saisis à la main.
2. Vous pouvez changer un statut. **Tout statut non vert exige une justification, et tout écart avec le calcul aussi.** Le statut global se recalcule à l'écran (un rouge donne un rouge, un orange donne au moins un orange) ; une **dérogation** exige une justification.
3. Renseignez le message clé, le commentaire de direction, les décisions demandées et les prochaines étapes (une par ligne : « texte | AAAA-MM-JJ »), et le plan d'action des risques majeurs.
4. **Enregistrer le brouillon**, puis **Actualiser les indicateurs** si les données ont changé (vos statuts sont conservés), puis **Valider la météo**. Une météo validée est **figée** : pour la période suivante, créez-en une nouvelle (une seule météo par période).

### Générer le PowerPoint

**Qui peut ?** Gestionnaire, Administrateur.

1. **Présentation PowerPoint** (ou le bouton **Générer PowerPoint** de la fiche projet) : choisissez la **météo (période)**, le **modèle** et les **sections** à inclure. La **prévisualisation** montre chaque diapositive (avec une version texte repliable). Les sections sans donnée sont masquées si le modèle le demande.
2. **Générer le PowerPoint**, puis choisissez la livraison : **Télécharger sur ce poste**, **Enregistrer dans OneDrive** (dossier `presentations/<code du projet>/`, sans jamais écraser un fichier) ou les deux. La génération se fait **dans votre navigateur : aucune donnée n'est envoyée à un service tiers**.
3. Le **journal des générations** (date, fichier, modèle, livraison, emplacement, résultat) est affiché sous l'aperçu.

Le modèle standard comporte 10 diapositives : garde, météo globale, dimensions, indicateurs clés, planning et jalons, risques, décisions demandées, points d'attention et actions, prochaines étapes, annexes. **Paramétrage → Modèles de présentation** : dupliquer le modèle standard puis le modifier (thème, logo PNG ou JPEG, diapositives, blocs de champs dynamiques, textes libres, images, liens). Seul l'Administrateur supprime un modèle.

---

## 18. Boîte à outils méthodologique

Menu **Méthodes** (module activé par l'Administrateur) et onglet **Méthodes** de la fiche projet. La bibliothèque rassemble des **fiches de méthode** : objectifs, quand les utiliser, étapes, entrées et sorties, rôles, règles, pièges, critères de succès, références aux normes et modèles associés.

### Consulter et rechercher

**Qui peut ?** Tous les profils (un Utilisateur ne voit que les fiches **publiées** ou **obsolètes**).

1. **Bibliothèque** : cartes ou tableau (**Afficher en tableau**), filtres par phase, catégorie et type, tri, **Afficher plus** pour la suite des résultats.
2. **Recherche avancée** : tous les filtres (maturité, rôle, livrable, outil, norme, statut, fiches à revoir, archivées). Dans la zone de recherche, **ET** et **OU** combinent les mots, **-mot** exclut un mot et les guillemets cherchent une expression exacte.
3. **Mes favoris**, **Consultées récemment**, l'historique de recherche et les **filtres enregistrés** sont propres à votre poste : rien n'est écrit dans OneDrive.
4. Quand aucune fiche ne correspond, l'écran affiche « Aucune fiche ne correspond. Modifiez la recherche ou les filtres. ».

### Créer, relire, valider et publier une fiche

**Qui peut ?** Gestionnaire, Administrateur (les droits peuvent être restreints par l'Administrateur).

1. **Nouvelle fiche** : titre, phase, catégorie et type sont obligatoires. Les listes se saisissent une entrée par ligne ; les étapes en « titre | description » ; la description détaillée en blocs séparés par une ligne vide (« # » titre, « > » remarque, lignes « - » liste). La fiche est créée en **brouillon**.
2. **Demander une revue** : désignez les relecteurs et le validateur. Chaque relecteur répond (acceptée, à compléter, refusée) dans **Revue et validation** ; un commentaire est obligatoire sauf pour une acceptation. Une réponse négative renvoie la fiche en brouillon.
3. Le validateur prend la **Décision de validation**, puis **Publier**. Une fiche ne peut pas être publiée sans validation, sauf dérogation motivée si l'Administrateur l'a autorisée.
4. Une fiche publiée ne se modifie pas : **Nouvelle version** (motif obligatoire) la ramène en brouillon et conserve la version publiée dans l'historique. **Dépublier** et **Rendre obsolète** demandent aussi un motif.
5. L'onglet **Versions** compare deux versions et restaure une version ancienne **sous forme de nouvelle version**.
6. **Dupliquer**, **Archiver**, **Verrouiller** sont aussi proposés ; **Supprimer** est réservé à l'Administrateur (suppression logique, fiche récupérable).

### Recommandations et création depuis une méthode

**Qui peut ?** Lecture : tous les profils ; création : Gestionnaire, Administrateur.

1. L'onglet **Méthodes** de la fiche projet et l'écran **Recommandations** proposent des fiches selon la phase du projet, ses risques, ses décisions et ses documents attendus manquants. Chaque suggestion indique **Pourquoi** elle est proposée.
2. **Créer une tâche depuis une méthode** (la fiche entière ou une étape), **Créer un risque**, **Créer une décision** et **Créer un document depuis un modèle** créent l'objet dans le projet choisi. La fiche mémorise le lien et compte l'utilisation (onglet **Utilisation**).
3. Un document généré est un fichier écrit dans `documents/<code du projet>/` du dossier OneDrive (jamais d'écrasement) et une fiche **brouillon** dans la bibliothèque documentaire.

---

## 19. Navigation, recherche et notifications

### Menu et fil d'Ariane

Le menu est regroupé en **Pilotage**, **Collaboration** et **Paramétrage**. Il n'affiche que ce que votre profil peut ouvrir et que l'Administrateur a activé. Sur petit écran, le bouton **Menu** déplie la liste (Échap la referme). Le **fil d'Ariane** sous l'en-tête indique où vous êtes ; chaque niveau parent est un lien.

### Recherche globale

**Qui peut ?** Tous les profils (vous ne trouvez que ce que vous avez le droit de voir).

1. Cliquez dans le champ de l'en-tête ou appuyez sur la touche **/**, saisissez au moins 2 caractères, puis Entrée.
2. La page **Recherche** liste les projets, tâches, jalons, risques, décisions, documents, communications, réunions et fiches méthode, avec le type, le projet, la phase, le statut et la date. Les termes trouvés sont surlignés.
3. **ET** et **OU** combinent les mots, **-mot** exclut un mot, les guillemets cherchent une expression exacte. Cochez un ou plusieurs **types d'objets** pour restreindre la liste.
4. Un clic ouvre directement l'objet ; dans la page d'un projet, l'objet est entouré. Sans résultat : « Aucun résultat. Essayez d’autres termes ou retirez un filtre de type. »

### Liens et méthodes

Le bouton **Liens et méthodes** des risques, décisions, tâches, jalons, réunions et météos ouvre un panneau avec les documents, communications, réunions, décisions, risques et fiches méthode liés, et les **méthodes recommandées**. Sans lien : « Aucun objet lié pour le moment. »

### Notifications

La **cloche** de l'en-tête indique le nombre de notifications non lues (et combien sont critiques). Elle ouvre les plus récentes ; **Voir toutes les notifications** ouvre la page complète.

1. Filtrez par catégorie, importance, texte ou **non lues seulement**. **Marquer comme lue** (ou **Tout marquer comme lu**) enregistre la lecture **sur ce poste** seulement.
2. Les catégories : documents à valider ou publier, communications à valider ou diffuser, réunions à préparer, actions en retard, risques critiques, décisions en attente, météo à mettre à jour, fiches méthode à revoir, autres alertes, événements, envois à confirmer.
3. **Préférences de notification** : décochez une catégorie pour ne plus l'afficher ni la compter. Une notification dont l'état change (par exemple la criticité d'un risque) redevient non lue.
4. Sans notification : « Aucune notification pour ces critères. »

### Tableaux de bord

L'onglet **Synthèse** d'un projet et le tableau de bord du portefeuille ajoutent une **Vue d'ensemble des modules** : météo, documents, communications, réunions, décisions, risques et méthodes (projet) ; météo consolidée, risques critiques, décisions, documents et communications en retard (portefeuille).
