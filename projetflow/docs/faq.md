# FAQ ProjetFlow

Réponses courtes aux questions fréquentes. Pour les procédures détaillées : [guide utilisateur](user-guide.md) et [guide de l'Administrateur](admin-guide.md).

## Sommaire

- [Démarrage et navigateur](#démarrage-et-navigateur)
- [Profils, comptes et mots de passe](#profils-comptes-et-mots-de-passe)
- [Données, OneDrive et synchronisation](#données-onedrive-et-synchronisation)
- [Projets, planning et gouvernance](#projets-planning-et-gouvernance)
- [Portefeuille, rapports et exports](#portefeuille-rapports-et-exports)
- [Paramétrage](#paramétrage)
- [Documents](#documents)
- [Communication](#communication)
- [Météo et PowerPoint](#météo-et-powerpoint)
- [Sécurité et confidentialité](#sécurité-et-confidentialité)

---

## Démarrage et navigateur

**Quel navigateur utiliser ?**
Microsoft Edge ou Google Chrome. Firefox et Safari ne permettent pas de choisir un dossier : l'application l'indique et reste en mode local.

**Dois-je installer quelque chose ?**
Non. L'application est un fichier `projetflow.html` qui s'ouvre dans le navigateur. Il n'y a pas de serveur.

**Où sont mes données ?**
Dans des fichiers JSON dans un dossier OneDrive synchronisé sur votre poste. Le navigateur ne garde que la configuration locale, la session, les comptes du poste et les écritures en attente.

**Je vois « Bienvenue dans ProjetFlow » mais aucun projet.**
Vérifiez l'indicateur de synchronisation en haut de page. Si le dossier n'est pas connecté, voyez « OneDrive non configuré » dans le [guide utilisateur, § 4](user-guide.md#4-autoriser-laccès-aux-données-onedrive).

**Puis-je travailler sans connexion ?**
Oui, dans les limites suivantes : vos modifications sont **mises en file** puis écrites au retour de l'accès (indicateur « Hors ligne · n en attente »). Si l'application ne peut pas lire le dossier du tout, elle affiche la dernière copie saine connue sur ce poste.

---

## Profils, comptes et mots de passe

**Quelle différence entre Utilisateur, Gestionnaire et Administrateur ?**
Utilisateur : consultation. Gestionnaire : création et modification des projets, tâches, risques, décisions, portefeuille. Administrateur : comptes, dossier de données, paramétrage, suppression de projets. Tableau complet : [guide utilisateur, § 2](user-guide.md#2-les-rôles-et-leurs-permissions).

**Pourquoi n'ai-je pas besoin de mot de passe en Utilisateur ?**
Le profil Utilisateur est un profil de consultation par défaut ; seuls Gestionnaire et Administrateur exigent une connexion.

**J'ai perdu mon mot de passe.**
Il n'est pas récupérable. Demandez à un Administrateur de le **réinitialiser** : il vous remettra un mot de passe temporaire (valable 24 h) que vous devrez changer à la première connexion.

**Mon compte fonctionne sur un poste mais pas sur un autre.**
Les comptes sont enregistrés **dans le navigateur de chaque poste**. Un Administrateur doit créer le compte sur l'autre poste (voir [guide de l'Administrateur, § 2](admin-guide.md#2-première-configuration-et-comptes)).

**Combien de temps reste-t-on connecté ?**
30 minutes d'inactivité ou 8 heures au total par défaut ; l'Administrateur peut changer ces durées (de 1 minute à 24 heures) pour l'appareil.

**« Trop de tentatives. Réessayez dans … »**
5 échecs de connexion ou plus bloquent l'identifiant (30 s, puis 1 min, 5 min, 15 min, 1 h). Attendez la fin du délai.

**Quelles règles pour un mot de passe ?**
12 caractères minimum et différent de l'identifiant.

**Puis-je supprimer le dernier Administrateur ?**
Non : « Impossible : il doit rester au moins un administrateur actif. » Créez-en un autre d'abord.

---

## Données, OneDrive et synchronisation

**Qui choisit le dossier OneDrive ?**
Uniquement un Administrateur, une fois par navigateur ([procédure](admin-guide.md#3-choisir-le-dossier-onedrive)).

**ProjetFlow utilise-t-il Microsoft Graph ou un compte Microsoft ?**
Non. L'application lit et écrit dans un dossier **local** que OneDrive synchronise, grâce à une autorisation du navigateur. Il n'y a ni connexion Microsoft, ni jeton, ni appel réseau de l'application.

**Que signifie « À jour » ?**
L'application peut lire et écrire dans le dossier local. Elle ne sait pas si OneDrive a déjà envoyé les fichiers dans le nuage : regardez l'icône OneDrive du système.

**Pourquoi la fenêtre « Accès aux données OneDrive » revient-elle ?**
Le navigateur ne mémorise pas toujours l'autorisation. Choisissez **Mémoriser cette autorisation** sur un poste personnel. Si l'indicateur affiche « Autorisation requise », cliquez sur **Réactiver l'accès**.

**Que se passe-t-il si deux personnes modifient la même chose ?**
Rien n'est écrasé. Si les modifications ne se recoupent pas, elles sont fusionnées automatiquement. Sinon, l'indicateur affiche « Conflit à résoudre » et vous choisissez la version à garder ; l'autre est archivée ([procédure](user-guide.md#résoudre-un-conflit-de-synchronisation)).

**Mes modifications sont-elles perdues si je ferme l'onglet hors ligne ?**
Non : chaque modification est enregistrée localement **avant** d'être écrite, puis rejouée à la reprise.

**Un fichier est signalé « illisible ou invalide ».**
Il est probablement tronqué par une synchronisation partielle ou modifié à la main. L'application affiche la dernière copie saine et **n'écrase jamais** le fichier. Un Administrateur peut restaurer la version précédente depuis l'historique des versions OneDrive.

**Y a-t-il une sauvegarde automatique ?**
Non, l'application n'en propose pas. Utilisez l'**historique des versions** de OneDrive (restauration d'un fichier) et une copie périodique du dossier ailleurs. Détails : [guide de l'Administrateur, § 7](admin-guide.md#7-sécurité-et-partage-du-dossier).

**Mes collègues ne voient pas mes modifications.**
Elles doivent d'abord être écrites (indicateur « À jour »), puis synchronisées par OneDrive, puis relues par l'application de l'autre poste (contrôle toutes les 30 secondes).

---

## Projets, planning et gouvernance

**Pourquoi ne puis-je pas modifier un projet ?**
Soit votre profil est Utilisateur, soit le projet est **archivé** (« Un projet archivé n'est plus modifiable. »), soit le dossier est en lecture seule.

**Pourquoi un projet n'apparaît-il pas dans ma liste ?**
Il est peut-être réservé aux Gestionnaires et Administrateurs (visibilité), archivé (cochez **Inclure les projets archivés**), ou masqué par vos filtres (**Réinitialiser**).

**Comment archiver un projet ?**
Fiche du projet → **Archiver**, possible seulement s'il est **clôturé ou annulé**. L'**Administrateur** peut aussi le **supprimer** (suppression logique : l'historique est conservé).

**Pourquoi mon changement de statut est-il refusé ou « en attente » ?**
Un cycle de vie est activé : la transition peut être réservée à un profil, exiger un motif ou une **approbation** (« Approbation en attente »). Voir [guide de l'Administrateur, § 6](admin-guide.md#6-workflows-cycle-de-vie-et-approbations).

**Qui peut approuver une transition ?**
Les rôles désignés dans le cycle de vie. L'écran de décision est dans la page **Workflows**, réservée à l'Administrateur : c'est donc l'Administrateur qui traite les demandes en pratique.

**Que signifient les dates en « jours ouvrés » ?**
Les durées et dates du planning ne comptent que les jours travaillés (lundi–vendredi par défaut, hors jours fériés définis par l'Administrateur).

**Qu'est-ce que le chemin critique ?**
La suite de tâches dont tout retard décale la fin du projet. Il est signalé « CP » dans le Gantt et en trait épais dans le PERT.

**Pourquoi mes dates changent-elles toutes seules ?**
Les tâches en mode **Automatique** se recalculent d'après leurs dépendances. Passez une tâche en mode **Manuelle** pour figer son début.

**Comment annuler un déplacement dans le Gantt ?**
Au clavier : **Échap** avant de valider. Après coup, modifiez la tâche.

**Pourquoi le Kanban affiche-t-il « limite de n dépassée » ?**
La colonne a une limite WIP et contient plus de cartes. C'est un avertissement : le déplacement n'est pas bloqué.

**Une décision approuvée n'est plus modifiable : est-ce normal ?**
Oui. Une décision approuvée ou rejetée est **figée** pour la traçabilité. Utilisez **Nouvelle version** pour la remettre en question.

**Pourquoi l'alerte revient-elle après l'avoir acquittée ?**
L'acquittement est lié à la situation au moment de l'acquittement ; si elle s'aggrave (criticité plus forte, date dépassée…), l'alerte réapparaît.

**Puis-je ajouter un document à un projet ?**
L'onglet **Documents** liste les documents rattachés (par exemple créés par un modèle de projet). Il n'existe pas d'écran d'ajout manuel de document ; pour les comités, des **références** (nom et lien http/https) peuvent être ajoutées aux pièces jointes.

**Comment gérer la charge de travail ?**
Elle se lit dans **Portefeuille → Tableau de bord → Charge des ressources** : jours restants des tâches ouvertes assignées, en pourcentage d'une capacité de 4 semaines (20 jours avec 5 jours ouvrés). Il n'y a pas de capacité individuelle ni de gestion des congés.

---

## Portefeuille, rapports et exports

**Qui peut créer un portefeuille ?**
Les Gestionnaires et Administrateurs. Les **directions** et **objectifs stratégiques** sont gérés par l'Administrateur seul.

**Rattacher un projet à un portefeuille modifie-t-il le projet ?**
Non : le rattachement est un enregistrement séparé.

**D'où viennent les indicateurs du portefeuille ?**
Ils sont **calculés** à partir des projets que votre profil peut voir ; ils ne sont pas stockés. Pour garder une photo à une date donnée, utilisez **Figer la situation actuelle**.

**Quels formats d'export existent ?**
CSV (Excel), JSON et PDF pour les rapports ; CSV et JSON pour la liste des projets. Les exports sont **téléchargés** par le navigateur et **journalisés** ; rien n'est écrit sur OneDrive.

**Le CSV s'ouvre mal dans Excel.**
Le fichier est prévu pour Excel en français (séparateur « ; », virgule décimale, UTF-8 avec BOM). Ouvrez-le par double-clic ; en cas de colonne unique, utilisez **Données → À partir du texte/CSV** avec le séparateur « ; ».

**Pourquoi une cellule commence-t-elle par une apostrophe dans le CSV ?**
Les valeurs qui commenceraient par `=`, `+`, `-` ou `@` sont neutralisées pour éviter l'exécution de formules à l'ouverture.

**Mon export est incomplet.**
Il ne contient que les projets que **votre profil** peut consulter, avec les **filtres** actifs.

---

## Paramétrage

**Qui peut ajouter un champ personnalisé ?**
L'Administrateur. Un champ ne se supprime jamais : il s'archive, ses valeurs restent lisibles.

**Puis-je annuler un changement de paramétrage ?**
Oui : **Paramétrage → Versions → Restaurer**. 20 versions sont conservées et la restauration est réversible.

**Les Gestionnaires peuvent-ils créer des modèles de projet ?**
Seulement si l'Administrateur a coché **Gérer les modèles de projet** (idem pour les listes de valeurs). Sinon : « Ce droit n'a pas été accordé aux Gestionnaires par l'Administrateur. »

**Pourquoi ma couleur principale est-elle refusée ?**
Elle doit rester lisible avec du texte blanc (contraste 4,5 : 1 minimum). Choisissez une couleur plus foncée. Elle s'applique au thème clair seulement.

**Puis-je recevoir des notifications par e-mail ?**
Non. Les notifications sont internes à l'application (menu **Notifications**) : il n'y a pas de serveur d'envoi.

**Puis-je changer la langue ?**
Non : seul le français est disponible.

---

## Documents

**Où sont mes fichiers ?**
ProjetFlow ne garde que la **fiche** (métadonnées, version, statut, liens). Le fichier reste dans OneDrive, SharePoint ou Teams, sauf ceux **générés depuis un modèle**, écrits dans `documents/<code du projet>/` du dossier de données.

**Pourquoi ne puis-je pas modifier un document ?**
Seul un **brouillon** est modifiable. Pour un document publié, utilisez **Nouvelle version**. Un autre éditeur peut aussi détenir le **verrou** pendant 30 minutes (durée réglable).

**Pourquoi la publication est-elle refusée ?**
Un document ne peut être publié qu'après validation. L'Administrateur peut autoriser une dérogation (motif obligatoire) dans **Réglages des documents**.

**Pourquoi ma liste « À traiter » est-elle vide alors qu'on m'a demandé une revue ?**
Votre compte n'est pas associé à une personne. Demandez à un Administrateur de faire le lien dans **Réglages des documents → Personnes et comptes**.

**Un document « confidentiel » est-il vraiment protégé ?**
Non, pas techniquement : la confidentialité masque le document dans l'application, mais toute personne qui accède au dossier OneDrive peut lire `documents.json`. Protégez le fichier source dans OneDrive ou SharePoint.

**Mes favoris et ma liste de documents récents sont-ils partagés ?**
Non : ils restent sur votre poste (navigateur) et ne sont jamais écrits dans OneDrive.

---

## Communication

**ProjetFlow envoie-t-il les e-mails ou les messages Teams ?**
Non : il n'y a pas de serveur. Pour une communication validée, il **prépare** un lien de messagerie ou un texte à copier et enregistre la diffusion après votre confirmation explicite.

**Pourquoi ne puis-je pas diffuser une communication ?**
Elle doit être **validée** (ou programmée) et le contenu ne doit pas avoir changé depuis la validation. Modifier le message annule la validation : soumettez-la de nouveau.

**Pourquoi ne puis-je pas valider ma propre communication ?**
L'auteur ne valide pas lui-même. Un autre Gestionnaire ou un Administrateur doit décider ; un Administrateur peut valider la sienne en indiquant un motif.

**Pourquoi n'ai-je aucune notification ?**
Les notifications sont adressées à un rôle ou à une personne selon les règles réglées par l'Administrateur. Elles sont évaluées quand un Gestionnaire ou un Administrateur ouvre le centre de notifications. Votre compte doit aussi être associé à une personne pour les notifications ciblées.

**Où sont mes notifications « lues » ?**
Sur votre poste uniquement (navigateur) : elles ne sont jamais écrites dans OneDrive.

**Les coordonnées des parties prenantes sont-elles protégées ?**
Non techniquement : une fiche « confidentielle » est masquée aux Utilisateurs, mais toute personne qui accède au dossier OneDrive peut lire `stakeholders.json`.

---

## Météo et PowerPoint

**D'où viennent les statuts proposés ?**
Des données réelles du projet (retards, avancement, budget, risques, décisions, communication, parties prenantes, charge). Périmètre et qualité sont saisis à la main. Vous pouvez modifier un statut en le justifiant.

**Pourquoi la météo refuse-t-elle de s'enregistrer ?**
Tout statut non vert exige une justification, et tout écart avec le calcul aussi. Une dérogation du statut global exige elle aussi une justification, et une période ne peut avoir qu'une météo par projet.

**Puis-je modifier une météo validée ?**
Non : elle est figée avec ses indicateurs. Créez la météo de la période suivante.

**Mes données sont-elles envoyées quelque part pour fabriquer le PowerPoint ?**
Non. Le fichier est fabriqué dans votre navigateur, sans aucune connexion réseau ; il est téléchargé sur votre poste et, si vous le demandez, enregistré dans le dossier OneDrive de l'application.

**Où est enregistrée la présentation ?**
Dans `presentations/<code du projet>/` du dossier de données ; un fichier existant n'est jamais écrasé (suffixe `-2`, `-3`…).

**Pourquoi des diapositives manquent-elles ?**
Le modèle masque les sections sans donnée (planning, risques, décisions, actions, étapes, annexes) et vous pouvez décocher des sections avant de générer.

---

## Sécurité et confidentialité

**Les profils protègent-ils les données ?**
Non, pas à eux seuls. Les profils organisent l'usage ; ce sont les **droits de partage du dossier OneDrive** qui décident qui peut lire ou modifier les fichiers. Donnez la **lecture seule** aux personnes qui ne doivent pas modifier.

**Les mots de passe sont-ils stockés ?**
Jamais en clair : seul un hachage salé est conservé, sur le poste. Ils ne sont pas récupérables.

**Que fait l'application sur Internet ?**
Rien : elle n'effectue aucun appel réseau. Seule la synchronisation de OneDrive, indépendante de l'application, utilise le réseau.

**Le journal d'audit est-il infalsifiable ?**
Non. Il trace les actions importantes mais ne remplace pas le journal d'activité OneDrive / Microsoft 365 si une preuve est nécessaire.

**Un lien dans un compte rendu de comité ne s'ouvre pas.**
Seuls les liens **http** et **https** sont acceptés ; les autres sont affichés en texte avec la mention « lien non autorisé ».

Une question absente ? Contactez votre Administrateur, ou consultez le [guide utilisateur](user-guide.md), le [guide de l'Administrateur](admin-guide.md) et la [revue de sécurité](security-review.md).

## Boîte à outils méthodologique

**Je ne vois pas une fiche que mon collègue Gestionnaire voit.** Les Utilisateurs ne voient que les fiches publiées ou obsolètes ; les brouillons, fiches en revue ou validées sont réservés aux Gestionnaires et Administrateurs.

**Pourquoi ne puis-je pas modifier une fiche publiée ?** Seul un brouillon est modifiable. Utilisez **Nouvelle version** (motif obligatoire) : la version publiée reste dans l'historique.

**Aucune méthode n'est recommandée pour mon projet.** Les recommandations ne portent que sur les fiches **publiées** et dépendent de la phase du projet, de la correspondance des phases et des règles actives (écran **Taxonomie des méthodes**). Chaque recommandation affiche la raison qui la justifie.

**Mes favoris et mon historique de recherche sont-ils partagés ?** Non : ils restent sur votre poste et ne sont jamais écrits dans OneDrive.

**Le document créé depuis un modèle a-t-il écrasé un fichier ?** Jamais : un nom déjà pris reçoit un suffixe.

## Navigation, recherche et notifications

**Je ne trouve pas un objet que je sais exister.** La recherche ne renvoie que ce que votre profil peut voir : un brouillon de fiche méthode, un document confidentiel ou un projet réservé sont invisibles pour un Utilisateur. Vérifiez aussi les filtres de type.

**Pourquoi mes notifications ne sont-elles pas les mêmes que celles d'un collègue ?** Les notifications sont calculées selon votre profil et vos projets visibles, et « lu » reste sur votre poste.

**Une notification que j'ai lue revient en non lue.** C'est voulu : l'état de l'objet a changé (par exemple la criticité d'un risque ou l'échéance d'une action).

**Le raccourci / ne fonctionne pas.** Il est ignoré pendant la saisie dans un champ ; cliquez en dehors d'un champ puis appuyez sur la touche.
