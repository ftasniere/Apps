# Guide de l'Administrateur

Ce guide s'adresse aux **administrateurs fonctionnels** (profil Administrateur) : mise en service, comptes, dossier de données, paramétrage. Pour l'usage quotidien, voir le [guide utilisateur](user-guide.md) ; pour les questions fréquentes, la [FAQ](faq.md) ; pour le déploiement pas à pas, la [checklist d'adoption](onboarding-checklist.md).

> **Captures d'écran.** Les encadrés « 🖼️ CAPTURE À INSÉRER » marquent l'endroit d'une capture à ajouter. Déposez les images dans `docs/images/` sous le nom indiqué, puis remplacez l'encadré par `![description](images/nom.png)`.

## Sommaire

1. [Votre rôle et vos permissions](#1-votre-rôle-et-vos-permissions)
2. [Première configuration et comptes](#2-première-configuration-et-comptes)
3. [Choisir le dossier OneDrive](#3-choisir-le-dossier-onedrive)
4. [Valider l'accès aux données et suivre la synchronisation](#4-valider-laccès-aux-données-et-suivre-la-synchronisation)
5. [Paramétrage général](#5-paramétrage-général)
6. [Workflows, cycle de vie et approbations](#6-workflows-cycle-de-vie-et-approbations)
7. [Sécurité et partage du dossier](#7-sécurité-et-partage-du-dossier)
8. [Champs personnalisés](#8-champs-personnalisés)
9. [Listes de valeurs](#9-listes-de-valeurs)
10. [Modèles de projet](#10-modèles-de-projet)
11. [Réglages du planning et de la gouvernance](#11-réglages-du-planning-et-de-la-gouvernance)
12. [Notifications](#12-notifications)
13. [Référentiels du portefeuille](#13-référentiels-du-portefeuille)
14. [Dépannage d'administration](#14-dépannage-dadministration)
15. [Documentation projet](#15-documentation-projet)
16. [Communication projet](#16-communication-projet)
17. [Météo projet et PowerPoint](#17-météo-projet-et-powerpoint)
18. [Boîte à outils méthodologique](#18-boîte-à-outils-méthodologique)
19. [Navigation et modules désactivés](#19-navigation-et-modules-désactivés)

**Principe commun du paramétrage.** Toute modification de configuration suit le même chemin : vous remplissez le formulaire → **Prévisualiser** → l'**aperçu des modifications** s'affiche → **Confirmer et appliquer** (ou **Annuler**). Une écriture conserve d'abord la **version précédente** de la configuration (20 versions conservées, restaurables). Rien n'est appliqué sans aperçu.

---

## 1. Votre rôle et vos permissions

L'Administrateur a **tous les droits** des autres profils, plus ceux-ci :

| Action                                                                                                        | Où ?                                                                                        |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Créer et gérer les comptes, réinitialiser un mot de passe, régler la durée de session                         | Menu **Utilisateurs**                                                                       |
| Choisir, tester, déconnecter le dossier OneDrive                                                              | Menu **Emplacement des données**                                                            |
| Régler l'organisation, les modules, les seuils, les notifications ; versions, import/export, réinitialisation | Menu **Paramétrage**                                                                        |
| Champs personnalisés, workflows, listes de valeurs, modèles                                                   | Menus **Champs personnalisés**, **Workflows**, **Listes de valeurs**, **Modèles de projet** |
| Jours fériés et colonnes du Kanban                                                                            | **Réglages du planning**                                                                    |
| Échelles de risques et seuils d'alerte de gouvernance                                                         | **Réglages de la gouvernance**                                                              |
| Supprimer un projet (suppression logique)                                                                     | Fiche du projet → **Supprimer**                                                             |
| Créer directions et objectifs stratégiques                                                                    | **Portefeuille** → **Portefeuilles**                                                        |

Les droits par action et par profil sont rappelés dans le [tableau du guide utilisateur](user-guide.md#2-les-rôles-et-leurs-permissions). **Cette matrice est fixée dans l'application** ; aucun fichier de données ne peut l'élargir.

---

## 2. Première configuration et comptes

### Créer le premier Administrateur

**Qui peut ?** Toute personne qui ouvre l'application la première fois sur un poste **sans administrateur** : c'est volontaire, il faut bien amorcer l'outil. La procédure n'est plus possible dès qu'un administrateur actif existe.

1. Ouvrez l'application → **Profil** → **Administrateur**.
2. La fenêtre **« Première configuration : créer l'administrateur »** s'affiche (avec un rappel de sécurité : lisez-le, voir § 7).
3. Saisissez : **Identifiant** (3 à 64 caractères : lettres minuscules, chiffres, point, tiret), **Nom affiché**, **Mot de passe** (12 caractères minimum, différent de l'identifiant), **Confirmer le mot de passe**.
4. **Créer le compte** : vous êtes connecté en Administrateur.

> 🖼️ **CAPTURE À INSÉRER — `premiere-configuration.png`** : fenêtre de première configuration.

> ⚠️ **Les comptes sont propres à chaque navigateur.** Les comptes sont enregistrés dans la base locale du navigateur (IndexedDB), pas dans le dossier OneDrive. Un compte créé sur un poste n'existe pas sur un autre : chaque poste (et chaque profil de navigateur) a sa propre première configuration et ses propres comptes. Prévoyez de créer les comptes sur chaque poste utilisé par des Gestionnaires. Les Utilisateurs (consultation) n'ont pas de compte.

### Gérer les comptes

**Qui peut ?** Administrateur. Menu **Utilisateurs**.

| Action                            | Procédure                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Créer un compte**               | **Nouveau compte** → **Identifiant**, **Nom affiché**, **Rôle** (Gestionnaire ou Administrateur) → **Créer**. Un **mot de passe temporaire** de 16 caractères s'affiche **une seule fois** : notez-le, transmettez-le par un canal sûr, puis **J'ai noté le mot de passe**. Il expire sous **24 heures** ; la personne doit le changer à sa première connexion |
| **Réinitialiser un mot de passe** | Ligne du compte → **Réinitialiser le mot de passe** → un nouveau mot de passe temporaire s'affiche une fois                                                                                                                                                                                                                                                    |
| **Changer le rôle**               | Liste déroulante de la ligne du compte                                                                                                                                                                                                                                                                                                                         |
| **Désactiver / Activer**          | Boutons **Désactiver** / **Activer** de la ligne                                                                                                                                                                                                                                                                                                               |
| **Régler la durée de session**    | Carte **Expiration de session** : **Inactivité avant expiration (minutes)** et **Durée maximale d'une session (heures)** (de 1 minute à 24 heures, l'inactivité ne dépassant pas la durée maximale) ; valeurs par défaut 30 min et 8 h ; **propres à l'appareil**                                                                                              |

> 🖼️ **CAPTURE À INSÉRER — `utilisateurs.png`** : page Utilisateurs.

**Règles et messages :**

| Message                                                       | Cause / solution                                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Cet identifiant est déjà utilisé.                             | Choisir un autre identifiant                                                                       |
| Impossible : il doit rester au moins un administrateur actif. | Vous ne pouvez pas désactiver ou rétrograder le dernier administrateur : en créer un autre d'abord |
| Le rôle doit être Gestionnaire ou Administrateur.             | Seuls ces deux rôles ont un compte                                                                 |
| Le mot de passe doit contenir au moins 12 caractères.         | Allonger le mot de passe                                                                           |
| Compte introuvable.                                           | Actualiser la page                                                                                 |

**Mots de passe.** Ils ne sont jamais stockés en clair (hachage PBKDF2 salé) et ne sont pas récupérables : en cas d'oubli, **réinitialisez**. Après 5 échecs de connexion, l'identifiant est bloqué temporairement (30 s, 1 min, 5 min, 15 min, 1 h).

---

## 3. Choisir le dossier OneDrive

**Qui peut ?** **Administrateur seulement.** À faire **une fois par navigateur** (la référence du dossier est propre au poste).

### Avant de commencer

- Utilisez **Microsoft Edge ou Google Chrome**. Sinon : « Ce navigateur ne permet pas de choisir un dossier. Utilisez Microsoft Edge ou Google Chrome. »
- Créez (ou repérez) un dossier **dédié** dans OneDrive, par exemple `OneDrive\ProjetFlow`, **partagé** avec les bonnes personnes et les bons droits (§ 7).
- Dans l'Explorateur Windows, faites un clic droit sur ce dossier → **Toujours conserver sur cet appareil**, pour que les fichiers soient présents en local.
- Évitez la racine du profil, **Documents**, **Bureau** et **Téléchargements** : le navigateur refuse certains dossiers système ; choisissez un sous-dossier.

### Procédure

1. Menu **Emplacement des données**. La carte **Emplacement actuel** indique l'état et, si un dossier existe, son nom, la date de sélection et la dernière synchronisation.
2. Carte **Choisir le dossier OneDrive** :
   - cochez **Créer un sous-dossier de données dans le dossier choisi** si vous voulez qu'un sous-dossier soit créé (nom proposé : **ProjetFlow**, modifiable dans **Nom du sous-dossier de données**) ;
   - cliquez sur **Choisir le dossier OneDrive…**.
3. Dans la fenêtre de sélection du navigateur, choisissez le dossier synchronisé et validez ; autorisez l'accès demandé par le navigateur.
4. L'application affiche **« Dossier OneDrive configuré et initialisé. »** : les fichiers de données manquants sont créés (vingt-trois fichiers `.json` : projets, tâches, risques, décisions, ressources, documents, communication, plan de communication, parties prenantes, réunions, notifications de communication, météo, modèles de présentation, générations de présentation, fiches de méthode, taxonomie des méthodes, modèles de méthode, portefeuille, paramètres, utilisateurs, rôles, audit, paramètres d'application). L'indicateur passe à **« À jour »**.

> 🖼️ **CAPTURE À INSÉRER — `emplacement-donnees.png`** : page « Emplacement des données » après sélection.

### Boutons de la page « Emplacement des données »

| Bouton                                         | Effet                                                                                                                       |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Connecter OneDrive** / **Réactiver l'accès** | Rouvre la demande d'autorisation du navigateur (si l'autorisation a été retirée)                                            |
| **Tester la lecture et l'écriture**            | Écrit puis relit un fichier d'essai : « Lecture et écriture : OK. »                                                         |
| **Initialiser les fichiers manquants**         | Crée les fichiers absents : « n fichier(s) créé(s). » ou « Aucun fichier manquant. »                                        |
| **File d'attente et conflits**                 | Affiche les écritures en attente et les conflits à résoudre                                                                 |
| **Déconnecter**                                | Coupe l'accès sans oublier le dossier : « Dossier déconnecté. »                                                             |
| **Oublier ce dossier**                         | Supprime la référence mémorisée sur ce poste : « Référence du dossier supprimée. » (les fichiers ne sont **pas** supprimés) |

### Autres postes

Sur **chaque autre poste**, un Administrateur doit refaire cette procédure (le dossier OneDrive est le même, synchronisé par OneDrive sur chaque poste). Ensuite tous les profils de ce poste utilisent le dossier.

---

## 4. Valider l'accès aux données et suivre la synchronisation

À chaque ouverture, si un dossier est connu, la fenêtre **« Accès aux données OneDrive »** s'affiche :

> L'application doit accéder au dossier OneDrive afin de lire et enregistrer les données de gestion de projets. Souhaitez-vous autoriser cet accès ?

| Choix                            | À recommander pour…                                                                                                              |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Autoriser**                    | Un poste partagé (valable pour la session)                                                                                       |
| **Autoriser une seule fois**     | Un usage ponctuel                                                                                                                |
| **Mémoriser cette autorisation** | Un poste personnel (la fenêtre ne revient plus ; le navigateur peut redemander sa propre permission, d'où **Réactiver l'accès**) |
| **Refuser**                      | Travailler en mode local (aucune lecture ni écriture OneDrive)                                                                   |

Les décisions de consentement sont journalisées.

**Suivre la synchronisation.** Cliquez sur l'indicateur en haut de page : tableau de la **file d'attente** (fichier, en attente depuis, tentatives, dernière erreur), tableau des **conflits**, bouton **Synchroniser maintenant**. Les états et leur sens sont décrits dans le [guide utilisateur, § 4](user-guide.md#4-autoriser-laccès-aux-données-onedrive).

**Hors ligne.** Chaque modification est mise en file **avant** d'être écrite : rien n'est perdu si le dossier est indisponible ou si l'onglet se ferme. La reprise est automatique (retour du réseau, bouton **Synchroniser maintenant**, contrôle toutes les 30 secondes).

**Conflits.** Deux postes qui modifient la **même donnée** produisent un conflit, jamais un écrasement. Fusion automatique si les modifications ne se recoupent pas ; sinon choix explicite par différence (procédure dans le [guide utilisateur, § 14](user-guide.md#résoudre-un-conflit-de-synchronisation)). La version écartée est archivée. Les copies de conflit créées par OneDrive (`projects-NOMDEPC.json`, `projects (1).json`) sont détectées et fusionnées sur demande, puis rangées dans le sous-dossier `conflicts/` (jamais supprimées).

> Limite : l'application ne sait pas si OneDrive a **envoyé** les fichiers dans le nuage ; elle décrit l'accès au dossier local.

---

## 5. Paramétrage général

Menu **Paramétrage**. La page a sept onglets : **Général**, **Modules**, **Seuils d'alerte**, **Notifications**, **Versions**, **Import / export**, **Réinitialisation**.

### Onglet Général

**Qui peut ?** Administrateur.

| Champ                                | Détail                                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Nom de l'organisation**            | 80 caractères max. ; affiché dans l'en-tête (valeur par défaut « Mon organisation » : l'en-tête affiche alors « ProjetFlow »)                   |
| **Logo**                             | PNG, JPEG ou SVG intégré, **256 Ko maximum** ; case **Retirer le logo**. Un SVG contenant du script ou une référence externe est refusé         |
| **Couleur principale**               | Format `#rrggbb` ; **contraste ≥ 4,5 : 1 avec le texte blanc** exigé (sinon : « Contraste insuffisant… : choisissez une couleur plus foncée. ») |
| **Couleur d'accent**                 | Format `#rrggbb`                                                                                                                                |
| **Langue**                           | Français                                                                                                                                        |
| **Fuseau horaire**                   | Ex. `Europe/Paris`                                                                                                                              |
| **Devise par défaut**                | Code ISO à 3 lettres, ex. `EUR`                                                                                                                 |
| **Format de date**                   | `DD/MM/YYYY`, `YYYY-MM-DD` ou `MM/DD/YYYY`                                                                                                      |
| **Jours ouvrés**                     | Jours de la semaine travaillés (calendrier du planning ; sert aussi à calculer la capacité : jours par semaine × 4)                             |
| **Droits limités des Gestionnaires** | Cases **Gérer les modèles de projet** et **Gérer les listes de valeurs** (fermées par défaut)                                                   |

Procédure : modifier → **Prévisualiser** → vérifier l'aperçu → **Confirmer et appliquer**. « Paramètres généraux enregistrés. »

> 🖼️ **CAPTURE À INSÉRER — `parametrage-general.png`** : onglet Général et aperçu des modifications.

> La **couleur principale personnalisée s'applique au thème clair seulement** ; le thème sombre conserve ses propres couleurs pour garantir la lisibilité.

### Onglet Modules

Active ou désactive **Planning** (Gantt, Kanban, PERT, calendrier) et **Gouvernance** (risques, décisions, changements, comités, alertes). **Projets** et **Paramétrage** sont le noyau (« Noyau : toujours actif »). Un module désactivé disparaît du menu et de ses pages (« Ce module a été désactivé par l'Administrateur. »). Procédure : bouton **Désactiver** / **Activer** → aperçu → confirmation. Les données ne sont pas supprimées.

### Onglet Seuils d'alerte

| Réglage                                                          | Défaut |
| ---------------------------------------------------------------- | ------ |
| Budget — **Avertissement à partir de (%)**                       | 90     |
| Budget — **Critique au-delà de (%)**                             | 100    |
| Planning — **Retard toléré (jours après la fin prévue)**         | 0      |
| Planning — **Échéance proche : prévenir à (jours, 0 = jamais)**  | 7      |
| Avancement — **Écart toléré avec l'avancement attendu (points)** | 15     |

Ils alimentent le centre d'**Alertes**. La criticité des **risques** se règle ailleurs (§ 11).

### Onglet Versions

Chaque modification conserve l'état précédent (20 versions). **Restaurer la version précédente** ou **Restaurer** une version du tableau (**Enregistrée le**, **Avant la modification**, **Par**). La restauration est elle-même réversible. Ne concerne que la **configuration**, jamais les données des projets.

### Onglet Import / export

- **Exporter la configuration** : télécharge un fichier JSON de la **configuration seule** (jamais projets, comptes ni journaux), avec version et empreinte.
- **Importer** : choisir le **Fichier de configuration (.json)** → aperçu des écarts → confirmation. Les champs personnalisés s'ajoutent ou se mettent à jour par clé (jamais supprimés). La version actuelle est conservée.

| Message                                                                                    | Cause                        |
| ------------------------------------------------------------------------------------------ | ---------------------------- |
| Ce fichier n'est pas une configuration ProjetFlow.                                         | Mauvais fichier              |
| Fichier de configuration illisible (JSON invalide).                                        | Fichier abîmé                |
| L'empreinte de la configuration est incorrecte : le fichier a été modifié ou est corrompu. | Fichier modifié après export |
| Cette configuration a été exportée par une version plus récente de ProjetFlow.             | Mettre l'application à jour  |
| Sections non autorisées dans une configuration : …                                         | Fichier non conforme         |

### Onglet Réinitialisation

Remet des **sections** à leur état d'origine (Paramètres généraux, Modules, Seuils d'alerte, Listes de valeurs, Cycles de vie, Notifications, Modèles de projet, Champs personnalisés). Aucune donnée de projet n'est supprimée ; les champs personnalisés sont archivés ; un instantané est conservé (donc réversible). Procédure : cocher les sections → saisir **RÉINITIALISER** dans **Confirmation** → **Prévisualiser la réinitialisation** → confirmer.

---

## 6. Workflows, cycle de vie et approbations

Menu **Workflows**. **Qui peut ?** Administrateur.

**Sans cycle de vie actif**, les statuts de projet sont **libres** : n'importe quel statut peut être choisi, sans règle de transition (comportement par défaut).

### Le cycle de vie recommandé

**Charger le cycle de vie recommandé** reprend les 10 statuts de projet en 6 étapes (Idée, Étude, Validation, Réalisation, Clôture, Archivage) : Idée → Étude → Validation → Lancé → En cours / En pause / En risque → Clôturé ou Annulé → Archivé. Gestionnaires et Administrateurs peuvent faire les transitions ; une **annulation exige un motif** ; le passage **Validation → Lancé exige l'approbation de l'Administrateur**.

### Définir un cycle de vie

1. Carte **Éditeur de cycle de vie**. Partez du **cycle de vie recommandé** (**Charger le cycle de vie recommandé**) ou du cycle actif (**Partir du cycle actif**).
2. Éditez les trois blocs :
   - **Étapes** : **Code de l'étape**, **Libellé de l'étape** ;
   - **Statuts** : **Code du statut**, **Libellé du statut**, **Étape du statut**, cases **Statut initial** (un seul) et **Statut final** (au moins un) ;
   - **Transitions** : **Statut de départ**, **Statut d'arrivée**, **Peut effectuer** (Gestionnaire, Administrateur), **Motif obligatoire**, **Approbation requise** + **Approuve** (rôles approbateurs).
3. **Enregistrer le brouillon**, puis **Valider** : l'application vérifie la cohérence et la compatibilité avec les statuts des projets existants. « Cycle de vie valide : il peut être activé. »
4. **Prévisualiser et activer** → aperçu → confirmation : « Cycle de vie activé. »
5. Pour revenir aux statuts libres : **Revenir aux statuts libres** (« Les transitions de statut ne seront plus contrôlées. »).

**Messages de validation fréquents :** « Au moins deux statuts sont nécessaires. » ; « Il faut un seul statut initial (actuellement n). » ; « Il faut au moins un statut final. » ; « Statut inaccessible depuis le statut initial : « x ». » ; « Impasse : le statut « x » n'a aucune transition sortante et n'est pas final. » ; « Transition « a → b » en double. » ; « Transition … : choisissez au moins un rôle (Gestionnaire, Administrateur). » ; « Code de statut invalide … (lettres minuscules, chiffres et souligné). »

> 🖼️ **CAPTURE À INSÉRER — `editeur-cycle-de-vie.png`** : éditeur de cycle de vie avec étapes, statuts et transitions.

### Approbations de transition

Une transition peut exiger l'**approbation** d'un rôle. Côté Gestionnaire : fiche projet → **Demander l'approbation**, puis le statut affiche « Approbation en attente ». Les demandes sont listées dans la carte **Demandes d'approbation** de la page **Workflows** (colonnes **Projet**, **Transition**, **Approbateurs**, **État**, **Demandée le**) avec les boutons **Approuver** et **Rejeter** (motif de rejet **obligatoire**).

Règles : si le demandeur a lui-même un rôle d'approbateur, aucune approbation n'est nécessaire ; **on ne décide pas de sa propre demande** (« Vous ne pouvez pas décider de votre propre demande. ») ; une approbation est à **usage unique** ; une demande déjà traitée affiche « Cette demande a déjà été traitée. »

> **Limite actuelle.** L'écran de décision des approbations se trouve dans la page **Workflows**, qui est **réservée à l'Administrateur**. Un Gestionnaire désigné comme approbateur ne dispose donc pas d'écran pour décider ; prévoyez que l'Administrateur traite les demandes, ou ne désignez que l'Administrateur comme approbateur.

Le workflow des **tâches** (colonnes du Kanban) est distinct : voir § 11.

---

## 7. Sécurité et partage du dossier

### Ce qu'il faut comprendre

ProjetFlow est une application **sans serveur** : les contrôles de profil se font **dans le navigateur**. Les **profils organisent l'usage, ils ne protègent pas les données**. Les vraies barrières sont les **droits de partage OneDrive**.

- Quiconque peut **lire** le dossier peut lire **tous** les fichiers (y compris les projets « Gestionnaires et administrateurs »).
- Quiconque peut **écrire** dans le dossier peut modifier les fichiers sans passer par l'application.
- Les comptes sont locaux à chaque navigateur : une personne qui contrôle un navigateur (outils de développement) peut en contourner les contrôles.

C'est pourquoi l'application affiche un **avertissement** à la première configuration et sur **Emplacement des données**. Détails et scénarios : [revue de sécurité](security-review.md).

### Configuration recommandée du dossier OneDrive

1. **Dossier dédié** à ProjetFlow, jamais à la racine d'OneDrive ni dans un dossier déjà largement partagé.
2. **Droits de partage = droits réels** : Administrateurs et Gestionnaires en **modification** ; Utilisateurs en **lecture seule** (l'application passe alors en état « Lecture seule » et n'écrit rien).
3. Partage par **personnes nommées ou groupe**, jamais par lien « toute personne » ; **désactiver le partage par lien** sur ce dossier ; revue périodique de la liste.
4. **Compte professionnel** (Microsoft 365) plutôt que personnel : journal d'activité et rétention disponibles.
5. **Historique des versions** OneDrive activé : c'est lui qui permet de restaurer un fichier altéré. Ne pas désactiver la corbeille.
6. Dossier de données en **« Toujours conserver sur cet appareil »**.
7. **Poste** : session verrouillée automatiquement, disque chiffré (BitLocker), une personne par profil de navigateur.
8. **Distribution de l'application** : fichier `projetflow.html` servi depuis un emplacement en **lecture seule**, avec somme de contrôle publiée ; pas de copie modifiable à côté des données.
9. **Sauvegarde** : copie périodique du dossier vers un emplacement distinct de OneDrive. Il n'y a **pas de fonction de sauvegarde** dans l'application : la restauration d'un fichier se fait par l'historique de versions OneDrive ou depuis une copie du dossier (les migrations de format s'appliquent à la lecture).
10. Le **journal d'audit** de l'application n'est pas infalsifiable : pour une preuve, s'appuyer sur le journal d'activité OneDrive / Microsoft 365.

---

## 8. Champs personnalisés

Menu **Champs personnalisés**. **Qui peut ?** Administrateur.

Un champ personnalisé s'ajoute aux **Projets**, **Tâches**, **Risques**, **Ressources** ou **Décisions** (filtre **Entité**).

### Créer un champ

1. **Nouveau champ**.
2. Renseignez :
   - **Entité** et **Type** (non modifiables ensuite) : **Texte**, **Nombre**, **Date**, **Liste déroulante**, **Oui / non**, **Utilisateur (personne)**, **Lien**, **Formule (calculé)** ;
   - **Libellé** (60 caractères max.) ;
   - **Clé technique** (non modifiable) : 2 à 32 caractères, minuscules, chiffres et souligné, commençant par une lettre ; unique par entité ; les noms `constructor` et `prototype` sont réservés ;
   - pour une **liste** : **Liste de valeurs partagée** ou **Options (une par ligne)** (au moins une, sans doublon, 100 caractères max.) ;
   - pour une **formule** : **Formule** ;
   - **Règles** : **Obligatoire**, **Visible dans les listes**, **Filtrable**, **Exportable** ; **Visible seulement si** et **Obligatoire seulement si** (condition sur un autre champ).
3. **Prévisualiser** puis **Créer le champ** (ou **Enregistrer** en modification).

> 🖼️ **CAPTURE À INSÉRER — `champ-personnalise.png`** : fenêtre « Nouveau champ personnalisé ».

### Formules

Références `[clé]`, opérateurs `+ - * /`, parenthèses, `si(condition ; alors ; sinon)`, `somme()`, `min()`, `max()`, `arrondi()`. **Aucun JavaScript** n'est exécuté. Séparateur d'arguments : `;`. Une formule ne peut référencer que des champs numériques ou calculés ; un champ calculé ne peut pas être obligatoire.

| Message                                                                  | Solution                        |
| ------------------------------------------------------------------------ | ------------------------------- |
| Champ inconnu dans la formule : [x].                                     | Corriger la clé                 |
| La formule ne peut référencer que des champs numériques ou calculés (…). | Référencer un champ numérique   |
| Dépendance circulaire entre champs calculés.                             | Rompre la boucle                |
| Fonction inconnue « x » (si, somme, min, max, arrondi).                  | Utiliser une fonction autorisée |
| Cette clé est déjà utilisée pour cette entité.                           | Choisir une autre clé           |
| Liste de valeurs inconnue : créez-la d'abord dans « Listes de valeurs ». | Créer la liste (§ 9)            |

### Cycle de vie d'un champ

Un champ **ne se supprime jamais** : il s'**archive** (bouton **Archiver**), ses valeurs restent lisibles ; **Réactiver** le remet en service. Un champ obligatoire ajouté ne bloque **jamais** les données existantes : la règle s'applique à la création et quand le formulaire enregistre ses champs personnalisés.

Les champs apparaissent dans le formulaire de projet, les listes (colonnes), les filtres, la fiche et les exports (selon leurs règles).

---

## 9. Listes de valeurs

Menu **Listes de valeurs**. **Qui peut ?** Administrateur ; **Gestionnaire** seulement si la case **Gérer les listes de valeurs** est cochée (§ 5).

1. **Nouvelle liste** → **Nom**, **Valeurs** (une par ligne : `code \| libellé`) → **Créer**.
2. **Modifier** une liste : une valeur retirée reste lisible dans les données existantes.

Une liste de valeurs sert de source à un champ personnalisé de type **Liste déroulante**.

Message si non autorisé : « Ce droit n'a pas été accordé aux Gestionnaires par l'Administrateur. »

---

## 10. Modèles de projet

Menu **Modèles de projet** (visible par tous). **Qui peut ?**

| Action                                         | Qui peut ?                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| Consulter, **Aperçu**                          | Tous                                                                       |
| **Créer un projet** depuis un modèle           | Gestionnaire, Administrateur                                               |
| **Nouveau modèle**, **Modifier**, **Archiver** | Administrateur ; Gestionnaire si **Gérer les modèles de projet** est coché |

### Créer un modèle

**Nouveau modèle** → **Nom du modèle**, **Description**, **Priorité**, **Phase**, **Objectifs (un par ligne)**, puis le contenu, une ligne par élément, champs séparés par `|` :

| Zone                        | Format d'une ligne                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Phases**                  | `clé \| nom`                                                                                                                  |
| **Tâches**                  | `clé \| nom \| clé de phase \| durée \| prédécesseurs` (prédécesseurs : `clé` ou `clé:FS:décalage`, séparés par des virgules) |
| **Jalons**                  | `clé \| nom \| tâches précédentes` (clés séparées par des virgules)                                                           |
| **Risques et opportunités** | `clé \| titre \| risk ou opportunity \| probabilité \| impact \| stratégie`                                                   |
| **Documents**               | `clé \| titre \| type`                                                                                                        |

Le modèle est validé (clés uniques, références existantes, pas de cycle, cotation dans l'échelle des risques). Chaque modification incrémente la **version** du modèle (v1, v2…).

### Appliquer un modèle

**Aperçu** (liste des éléments qui seront créés, avec avertissements) puis **Créer un projet** → **Nom du projet**, **Code**, **Chef de projet**, **Début prévu**, **Fin prévue** → **Créer le projet**. Le projet reçoit les valeurs par défaut du modèle, puis ses phases, tâches, jalons, risques et documents.

> **Limite.** L'application écrit plusieurs fichiers (tâches, risques, documents). Le modèle est validé en entier avant, mais si un échec survient en cours de route, les éléments déjà créés restent (ils sont listés dans l'erreur). Les modules désactivés sont ignorés avec un avertissement.

---

## 11. Réglages du planning et de la gouvernance

### Réglages du planning

Menu **Réglages du planning** (module Planning). **Qui peut ?** Administrateur.

- **Colonnes du Kanban (statuts des tâches)** : pour chaque colonne : **Code technique** (minuscules, chiffres, souligné, 2 à 30 caractères, commençant par une lettre), **Libellé de la colonne** (40 caractères max.), **Catégorie** (**À faire**, **En cours**, **Terminé**), **Limite WIP (facultative)**, boutons ↑ ↓ (**Monter la colonne** / **Descendre la colonne**), **Retirer la colonne**, **Ajouter une colonne**, puis **Enregistrer le workflow**. Au moins une colonne **Terminé** et une colonne **À faire** sont obligatoires. Défaut : À faire, En cours, En revue, Terminé.
- **Jours fériés (calendrier ouvré lundi–vendredi)** : **Date** + **Libellé** → **Ajouter** ; **Retirer** dans le tableau. Les dates de planning excluent ces jours.

Les **jours ouvrés** de la semaine se règlent dans **Paramétrage → Général**.

### Réglages de la gouvernance

Menu **Réglages de la gouvernance** (module Gouvernance). **Qui peut ?** Administrateur. Carte **Matrice de risques et alertes** :

| Réglage                                          | Détail                                                                                                                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Échelle de probabilité**, **Échelle d'impact** | Un libellé par ligne, du plus faible au plus fort (2 à 7 niveaux). Défaut : 5 niveaux chacune                                                              |
| **Niveaux de criticité**                         | `code \| libellé \| seuil minimal` ; le premier seuil vaut 1 ; criticité = probabilité × impact. Défaut : Faible (1), Moyen (5), Élevé (10), Critique (15) |
| **Niveau déclenchant une alerte**                | Défaut : Critique                                                                                                                                          |
| **Décision en attente : alerte après (jours)**   | Défaut 7                                                                                                                                                   |
| **Action : « échéance proche » (jours)**         | Défaut 3                                                                                                                                                   |
| **Demande de changement : alerte après (jours)** | Défaut 7                                                                                                                                                   |

---

## 12. Notifications

Les notifications sont **internes à l'application** (aucun e-mail : il n'y a pas de serveur). Menu **Notifications** : liste (**Date**, **Message**, **État** Lue / Non lue).

**Règles** : **Paramétrage → Notifications** : pour chaque événement, case **Active** et **Destinataires** (**Gestionnaires**, **Administrateurs**, et selon l'événement **Approbateurs**). Événements :

- Demande d'approbation d'une transition ;
- Décision sur une demande d'approbation ;
- Changement de statut d'un projet ;
- Modèle de projet appliqué ;
- Alerte critique.

Une notification n'interrompt jamais l'action qui la produit.

---

## 13. Référentiels du portefeuille

**Qui peut ?** Administrateur (directions et objectifs) ; Gestionnaire pour le reste du portefeuille.

Menu **Portefeuille → Portefeuilles**, carte **Directions et objectifs stratégiques** :

- **Nouvelle direction** (**Nom**) ;
- **Nouvel objectif stratégique** (**Libellé**, **Poids (1 à 10)**) : le poids pondère la **valeur stratégique** des projets rattachés ;
- **Archiver** retire un élément des choix sans l'effacer.

Ces référentiels sont ensuite utilisés dans les rattachements de projets, les filtres et le regroupement du tableau de bord. Voir le [guide utilisateur, § 11](user-guide.md#11-le-portefeuille).

---

## 14. Dépannage d'administration

| Symptôme / message                                                                                                 | Cause probable                                                   | Solution                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Un Gestionnaire « n'a pas de compte » sur un poste                                                                 | Les comptes sont locaux au navigateur                            | Créer le compte sur ce poste (§ 2)                                                                                                      |
| Un utilisateur a perdu son mot de passe                                                                            | Non récupérable                                                  | **Réinitialiser le mot de passe** (§ 2)                                                                                                 |
| « Impossible : il doit rester au moins un administrateur actif. »                                                  | Dernier administrateur                                           | Créer un autre administrateur avant                                                                                                     |
| « OneDrive non configuré » sur un poste                                                                            | Dossier jamais choisi sur ce poste                               | § 3                                                                                                                                     |
| « Autorisation requise » après redémarrage du navigateur                                                           | Permission du navigateur retirée                                 | **Emplacement des données** → **Réactiver l'accès** ; ou **Mémoriser cette autorisation**                                               |
| « Lecture seule » alors que la personne doit modifier                                                              | Droits de partage OneDrive insuffisants                          | Accorder le droit de **modification** sur le dossier                                                                                    |
| Test de lecture/écriture en échec : « contenu relu différent »                                                     | Synchronisation OneDrive en cours ou dossier verrouillé          | Réessayer ; vérifier que le dossier est « Toujours conserver sur cet appareil »                                                         |
| « Fichier momentanément illisible (hors ligne ou pas encore téléchargé par OneDrive). »                            | Fichier « à la demande » non téléchargé                          | Forcer le téléchargement du dossier ; attendre la synchronisation                                                                       |
| « Le fichier « X » est illisible ou invalide : il n'a pas été modifié. »                                           | Fichier tronqué (synchronisation partielle) ou modifié à la main | L'application affiche la dernière copie saine et n'écrase pas le fichier ; **restaurer la version précédente du fichier dans OneDrive** |
| Conflit persistant                                                                                                 | Deux postes modifient le même fichier                            | Le résoudre depuis l'indicateur (§ 4) ; sinon `conflicts/` contient les copies                                                          |
| Un module a disparu du menu                                                                                        | Module désactivé                                                 | **Paramétrage → Modules**                                                                                                               |
| Les modifications de paramétrage sont mauvaises                                                                    | —                                                                | **Paramétrage → Versions** → **Restaurer**                                                                                              |
| Une transition de statut est refusée                                                                               | Cycle de vie actif                                               | Vérifier les rôles de la transition (§ 6)                                                                                               |
| Une approbation reste « en attente »                                                                               | Personne n'a décidé                                              | **Workflows** → **Demandes d'approbation** (§ 6)                                                                                        |
| « Contraste insuffisant avec le texte blanc »                                                                      | Couleur principale trop claire                                   | Choisir une couleur plus foncée                                                                                                         |
| « Le logo ne doit pas dépasser 256 Ko. » / « Ce SVG contient du contenu actif ou une référence externe : refusé. » | Logo non conforme                                                | Réduire l'image ; utiliser un SVG sans script                                                                                           |
| Une page affiche « Une erreur inattendue est survenue »                                                            | Erreur non prévue                                                | Noter l'heure et l'action ; transmettre au support ; recharger                                                                          |

Pour tout autre cas, consultez la [FAQ](faq.md) et le [guide utilisateur, § 14](user-guide.md#14-résoudre-les-problèmes-fréquents).

---

## 15. Documentation projet

**Module Documents** : activez-le dans **Paramétrage → Modules**. Les réglages sont dans **Réglages des documents** (menu, Administrateur).

| Réglage                               | Effet                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Types de documents, catégories        | Une ligne par valeur, au format `code                                                                 | libellé`. Retirer une valeur n'efface aucun document existant. |
| Publication sans validation préalable | Désactivée par défaut. Activée, la publication d'un document non validé exige un motif de dérogation. |
| Journal de consultation sur ce poste  | Désactivé par défaut. Local au poste, rien n'est écrit dans OneDrive.                                 |
| Durée du verrou d'édition             | 5 à 480 minutes (30 par défaut). Un verrou expiré peut être repris.                                   |
| Alerte avant expiration               | 0 à 365 jours ; alimente la liste « Expiration proche ».                                              |

**Lier une personne à un compte.** Sur la même page, section **Personnes et comptes** : saisissez l'identifiant du compte de la personne. Sans ce lien, les revues et notifications d'un document ne peuvent pas lui être adressées directement (repli sur les rôles Gestionnaire et Administrateur) et la liste « À traiter » reste vide pour elle. Une personne liée ne peut être représentée que par son compte ou par un Administrateur. Chaque association est journalisée.

**Droits.** Voir le tableau du [guide utilisateur](user-guide.md#2-les-rôles-et-leurs-permissions) : seuls les Administrateurs suppriment logiquement, restaurent et règlent le module.

**Stockage.** Les fiches sont dans `documents.json`. Les fichiers générés depuis un modèle sont écrits dans `documents/<code du projet>/` du dossier de données (jamais écrasés) : prévoyez l'espace et la sauvegarde de ce dossier. Pour le détail technique : [documentation du module](documents.md).

**Sécurité.** La confidentialité est une règle de l'application, pas une barrière : toute personne ayant accès au dossier OneDrive peut lire `documents.json`. Protégez les fichiers sensibles côté OneDrive ou SharePoint (voir § 7).

---

## 16. Communication projet

**Module Communication** : activez-le dans **Paramétrage → Modules**. Les règles et réglages sont dans **Communication → Notifications** (onglets **Règles de déclenchement** et **Réglages**).

| Réglage                                  | Effet                                                                                                            |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Règle de déclenchement (6 déclencheurs)  | Activation, canaux (notification dans l'application, e-mail, Teams), rôles et personnes destinataires, fréquence |
| Seuil « fort » de la matrice             | De 2 à 5 (3 par défaut) : sépare les quadrants des parties prenantes                                             |
| Délai d'alerte de retard                 | De 0 à 90 jours                                                                                                  |
| Motif obligatoire pour l'auto-validation | Un Administrateur qui valide sa propre communication doit indiquer un motif (journalisé)                         |

**Personnes et comptes.** Les validations et les notifications ciblées s'appuient sur le lien personne ↔ compte (voir § 15, **Personnes et comptes**). Sans lien, elles se replient sur les rôles Gestionnaire et Administrateur.

**Aucun envoi réel.** ProjetFlow n'a pas de serveur : les canaux e-mail et Teams sont préparés (lien de messagerie, texte à copier) et confirmés par la personne ; le canal **webhook n'est pas disponible** (une adresse de webhook est un secret, jamais stockée dans les fichiers). Les notifications dans l'application sont déclenchées à l'ouverture du centre par un Gestionnaire ou un Administrateur (pas de tâche planifiée).

**Stockage.** Cinq fichiers dans le dossier de données : `communication.json`, `stakeholders.json`, `meetings.json`, `communication-plan.json` et `comm-notifications.json`. Les parties prenantes contiennent des **références de contact** lisibles par toute personne qui accède au dossier : limitez le partage du dossier (voir § 7) et évitez d'y saisir des données sensibles. Détails : [documentation du module](communication.md).

---

## 17. Météo projet et PowerPoint

**Module Météo** : activez-le dans **Paramétrage → Modules**. Deux écrans d'administration : **Règles de la météo** (menu) et **Modèles de présentation** (menu).

| Réglage                 | Effet                                                                                                                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Statut global           | Un rouge entraîne un rouge ; un orange entraîne un orange ; seuils optionnels « au moins N dimensions orange »                                                                                  |
| Seuils par dimension    | Planning (tâches en retard, écart d'avancement), budget (consommé, engagé), risques, décisions, communication, parties prenantes, ressources. Un seuil rouge doit être plus sévère que l'orange |
| Modèles de présentation | Créer, modifier, dupliquer (Gestionnaire et Administrateur) ; supprimer (Administrateur) ; le modèle standard est intégré et non modifiable                                                     |

**Stockage.** Trois fichiers dans le dossier de données : `project-weather.json`, `presentation-templates.json`, `presentation-generation.json`. Les présentations enregistrées dans OneDrive sont écrites dans `presentations/<code du projet>/` (jamais écrasées) : prévoyez l'espace et la sauvegarde de ce dossier.

**Sécurité.** La génération a lieu dans le navigateur ; la politique de sécurité du contenu interdit toute connexion réseau. Les images d'un modèle sont des PNG ou JPEG intégrés (256 Ko au plus). Voir la [documentation du module](weather.md).

---

## 18. Boîte à outils méthodologique

**Qui peut ?** Administrateur (écran **Taxonomie des méthodes**, menu Paramétrage).

1. **Activer le module** : Paramétrage des modules, case **Boîte à outils méthodologique** (module facultatif). Sans module activé, le menu **Méthodes** et l'onglet projet disparaissent.
2. **Taxonomie** : choisissez une liste (phases, catégories, types, maturité, rôles, normes, outils, livrables, étiquettes) puis saisissez une entrée par ligne « code | libellé | actif ». Un code utilisé par une fiche ne peut pas être supprimé : passez-le en **inactif**.
3. **Correspondances** : les phases méthodologiques proposées pour chaque phase de projet (démarrage, initialisation, réalisation, clôture), et les types de documents attendus par phase (un document attendu absent déclenche une recommandation).
4. **Règles de recommandation** : activez ou désactivez chaque règle, réglez son poids (1 à 100) et ses critères (phases, catégories, types, étiquettes, mots-clés).
5. **Réglages** : publication sans validation (dérogation motivée), nombre minimal de relecteurs, durée du verrou d'édition, intervalle de revue. Les droits de créer, modifier, relire, valider, publier et supprimer ne peuvent qu'être **restreints** : « Cette action a été restreinte par un Administrateur. » s'affiche aux profils exclus, et l'Administrateur conserve chaque droit.
6. **Import et export** : **Exporter la bibliothèque** télécharge un fichier JSON (contenu seulement). **Contrôler le fichier** vérifie un import sans rien écrire ; **Importer en brouillon** crée les fiches valides en brouillon avec de nouveaux identifiants. Aucune fiche n'est fournie par défaut.

---

## 19. Navigation et modules désactivés

**Qui peut ?** Administrateur.

Désactiver un module (Paramétrage, modules) le retire du menu, de la **recherche globale**, des **notifications**, des panneaux de **liens** et des **tableaux de bord**. Les données du module restent intactes dans leur fichier, et les liens qui y mènent ne sont pas signalés comme orphelins. Les notifications et préférences de lecture sont **locales au poste** de chaque personne : elles ne sont pas partagées et ne passent pas par OneDrive. Détails techniques : `docs/integration.md`.
