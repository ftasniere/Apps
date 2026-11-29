# Checklist d'adoption de ProjetFlow

Liste de contrôle pour déployer ProjetFlow dans une équipe, dans l'ordre. Cochez au fur et à mesure (`- [x]`). Chaque point renvoie à la procédure détaillée.

- Administrateurs : [guide de l'Administrateur](admin-guide.md)
- Chefs de projet et collaborateurs : [guide utilisateur](user-guide.md)
- Questions : [FAQ](faq.md)

> Durée indicative : 1 à 2 heures pour l'Administrateur, 30 minutes par Gestionnaire, 10 minutes par collaborateur.

---

## Phase 1 — Préparer le terrain (Administrateur, avant le premier lancement)

### Dossier OneDrive

- [ ] Créer un dossier **dédié** (ex. `OneDrive\ProjetFlow`), pas à la racine d'OneDrive ni dans un dossier déjà largement partagé.
- [ ] **Partager** le dossier avec des **personnes nommées ou un groupe** (jamais « toute personne »), puis **désactiver le partage par lien**. ([§ 7](admin-guide.md#7-sécurité-et-partage-du-dossier))
- [ ] Donner **Modification** aux Administrateurs et Gestionnaires ; **Lecture seule** aux collaborateurs qui ne font que consulter.
- [ ] Vérifier que l'**historique des versions** OneDrive est actif (c'est la restauration des fichiers).
- [ ] Prévoir une **sauvegarde périodique** du dossier hors OneDrive (l'application n'a pas de fonction de sauvegarde).
- [ ] Sur chaque poste, dans l'Explorateur : clic droit sur le dossier → **Toujours conserver sur cet appareil**.

### Distribution de l'application

- [ ] Placer `projetflow.html` dans un emplacement en **lecture seule** accessible à l'équipe (jamais à côté d'une copie modifiable des données).
- [ ] Publier la **somme de contrôle SHA-256** du fichier pour permettre de vérifier qu'il n'a pas été altéré.
- [ ] Confirmer que les postes ont **Microsoft Edge ou Google Chrome** à jour.

### Décisions d'organisation

- [ ] Désigner **au moins deux Administrateurs** (le dernier administrateur actif ne peut pas être désactivé).
- [ ] Lister les **Gestionnaires** (chefs de projet) et les postes qu'ils utilisent : leur **compte doit être créé sur chaque poste** (les comptes sont propres à chaque navigateur).
- [ ] Décider si un **cycle de vie** des projets est nécessaire, qui **approuve** les transitions (en pratique l'Administrateur) et si les Gestionnaires gèrent **modèles** et **listes de valeurs**.

---

## Phase 2 — Mise en service (Administrateur, sur le premier poste)

- [ ] Ouvrir `projetflow.html`, **Profil → Administrateur** et créer le **premier compte** (12 caractères minimum). Lire l'avertissement de sécurité affiché. ([§ 2](admin-guide.md#2-première-configuration-et-comptes))
- [ ] Menu **Emplacement des données** → **Choisir le dossier OneDrive…** ([§ 3](admin-guide.md#3-choisir-le-dossier-onedrive)). Résultat attendu : « Dossier OneDrive configuré et initialisé. »
- [ ] Cliquer sur **Tester la lecture et l'écriture** : « Lecture et écriture : OK. »
- [ ] Vérifier que l'indicateur en haut de page affiche **« À jour »**.
- [ ] Créer le **deuxième Administrateur** (menu **Utilisateurs** → **Nouveau compte**) ; noter et transmettre son mot de passe temporaire (affiché une seule fois, valable 24 h).
- [ ] Régler la **durée de session** si besoin (carte **Expiration de session**).

---

## Phase 3 — Paramétrage initial (Administrateur)

Menu **Paramétrage** (chaque changement passe par **Prévisualiser → Confirmer et appliquer**). ([§ 5](admin-guide.md#5-paramétrage-général))

- [ ] **Général** : nom de l'organisation, logo (PNG/JPEG/SVG ≤ 256 Ko), couleurs (contraste ≥ 4,5 : 1 pour la couleur principale), fuseau horaire, devise, format de date, **jours ouvrés**.
- [ ] **Droits limités des Gestionnaires** : cocher ou non **modèles de projet** et **listes de valeurs**.
- [ ] **Modules** : garder **Planning** et **Gouvernance** activés (ou désactiver ce dont l'équipe n'a pas besoin).
- [ ] **Seuils d'alerte** : budget (90 % / 100 %), retard, échéance proche, écart d'avancement.
- [ ] **Notifications** : choisir les événements actifs et leurs destinataires.
- [ ] **Réglages du planning** : ajouter les **jours fériés** et ajuster les **colonnes du Kanban**. ([§ 11](admin-guide.md#11-réglages-du-planning-et-de-la-gouvernance))
- [ ] **Réglages de la gouvernance** : vérifier les échelles de probabilité et d'impact, les niveaux de criticité et le niveau d'alerte.
- [ ] **Workflows** : si nécessaire, charger le **cycle de vie recommandé**, l'adapter, **Valider**, puis **Prévisualiser et activer**. ([§ 6](admin-guide.md#6-workflows-cycle-de-vie-et-approbations))
- [ ] **Listes de valeurs** et **Champs personnalisés** utiles dès le départ. ([§ 8](admin-guide.md#8-champs-personnalisés), [§ 9](admin-guide.md#9-listes-de-valeurs))
- [ ] **Modèles de projet** : créer 1 ou 2 modèles types. ([§ 10](admin-guide.md#10-modèles-de-projet))
- [ ] **Portefeuille** : créer les **directions** et **objectifs stratégiques** (poids de 1 à 10). ([§ 13](admin-guide.md#13-référentiels-du-portefeuille))
- [ ] **Paramétrage → Import / export** : **Exporter la configuration** et la conserver (point de départ réutilisable pour d'autres postes ou une restauration).

---

## Phase 4 — Poste par poste (Administrateur)

Pour **chaque autre poste** :

- [ ] Ouvrir `projetflow.html`, **Profil → Administrateur** (première configuration locale du poste : créer un compte Administrateur **pour ce poste**).
- [ ] **Emplacement des données** → **Choisir le dossier OneDrive…** (même dossier synchronisé).
- [ ] **Tester la lecture et l'écriture** ; indicateur **« À jour »**.
- [ ] Créer les comptes **Gestionnaire** de ce poste (menu **Utilisateurs**), remettre les mots de passe temporaires.
- [ ] Sur un poste partagé : choisir **Autoriser** (session) plutôt que **Mémoriser cette autorisation** à la fenêtre d'accès OneDrive.

---

## Phase 5 — Prise en main (Gestionnaires)

Parcours d'essai à réaliser sur un projet de test ([guide utilisateur](user-guide.md)).

- [ ] **Se connecter** : **Profil → Gestionnaire**, mot de passe temporaire, **choix d'un nouveau mot de passe**. ([§ 3](user-guide.md#3-connexion-et-choix-du-profil))
- [ ] **Autoriser** l'accès au dossier OneDrive et vérifier l'indicateur **« À jour »**. ([§ 4](user-guide.md#4-autoriser-laccès-aux-données-onedrive))
- [ ] **Créer un projet** (code, nom, statut, priorité, chef de projet) ; ajouter une personne et l'équipe. ([§ 6](user-guide.md#6-créer-et-suivre-un-projet))
- [ ] Créer une **phase**, des **tâches**, un **jalon** et une **dépendance** ; observer le recalcul des dates. ([§ 7](user-guide.md#7-tâches-jalons-et-dépendances))
- [ ] Ouvrir le **Gantt**, le **Kanban**, le **Calendrier** et **Définir une baseline**. ([§ 8](user-guide.md#8-gantt-kanban-calendrier-et-autres-vues))
- [ ] Saisir un **risque critique**, vérifier la **matrice** et l'**alerte**, l'**acquitter** avec un motif. ([§ 9](user-guide.md#9-risques-décisions-et-demandes-de-changement))
- [ ] Créer une **décision**, la **Décider**, constater qu'elle est **figée** ; créer une **demande de changement** et la mener jusqu'à la décision.
- [ ] **Rattacher** le projet à un portefeuille ; lire le **Tableau de bord** et la **Charge des ressources**. ([§ 10](user-guide.md#10-ressources-et-charge), [§ 11](user-guide.md#11-le-portefeuille))
- [ ] Générer un **rapport** et l'exporter en **CSV**, **JSON** et **PDF**. ([§ 12](user-guide.md#12-rapports-et-exports))
- [ ] **Se déconnecter** (**Profil → Se déconnecter**).

---

## Phase 6 — Prise en main (collaborateurs, profil Utilisateur)

- [ ] Ouvrir `projetflow.html` et **autoriser** l'accès OneDrive ; indicateur **« À jour »** ou **« Lecture seule »**.
- [ ] Consulter **Projets**, une **fiche projet** (11 onglets), le **planning** (Gantt, Kanban), les **risques** et **décisions**. ([§ 6 à 9](user-guide.md#6-créer-et-suivre-un-projet))
- [ ] Utiliser la **recherche** et les **filtres** de la liste des projets ; **exporter** la liste en CSV.
- [ ] Lire le tableau de bord du **portefeuille** et générer un **rapport**.
- [ ] Constater qu'une action de modification est refusée : « Action non autorisée pour votre profil. » (comportement normal)

---

## Phase 7 — Vérifications de recette (Administrateur)

À faire avant l'ouverture à toute l'équipe.

- [ ] **Hors ligne** : débrancher le réseau ou suspendre OneDrive, modifier une tâche → l'indicateur affiche **« Hors ligne · 1 en attente »** ; rebrancher → **« À jour »**.
- [ ] **Conflit** : sur deux postes, modifier le **même champ** d'un projet → **« Conflit à résoudre »** ; résoudre depuis l'indicateur. ([guide utilisateur, § 14](user-guide.md#résoudre-un-conflit-de-synchronisation))
- [ ] **Droits** : avec un compte Gestionnaire, tenter d'ouvrir **Utilisateurs** → « Accès refusé : vos droits ne permettent pas d'ouvrir cette page. »
- [ ] **Lecture seule** : un collaborateur en lecture seule voit l'indicateur **« Lecture seule »** et peut consulter.
- [ ] **Restauration** : restaurer une version précédente d'un fichier depuis OneDrive (test sur la copie, pas sur les données réelles) et vérifier que l'application la relit.
- [ ] **Configuration** : modifier un réglage puis **Paramétrage → Versions → Restaurer** pour valider le retour arrière.
- [ ] **Navigateur** : vérifier l'accessibilité clavier (menu Profil, Gantt) sur un poste représentatif.

---

## Phase 8 — Lancement et suivi

- [ ] Envoyer à l'équipe : le lien de l'application, le [guide utilisateur](user-guide.md), la [FAQ](faq.md) et le nom de l'Administrateur à contacter.
- [ ] Planifier une **session de démonstration** (30 minutes) : connexion, projet, planning, risques, rapport.
- [ ] Prévoir la **revue trimestrielle** : liste des personnes ayant accès au dossier, comptes inactifs à **désactiver**, versions de configuration, espace du dossier.
- [ ] Définir le **circuit de support** : à qui signaler une « erreur inattendue » (heure, action menée, message affiché).
- [ ] Après quelques semaines, collecter les besoins : champs personnalisés, modèles, workflow à ajuster.

---

## Rappels essentiels

- Les **profils ne protègent pas les données** : ce sont les **droits de partage OneDrive** qui comptent. ([§ 7](admin-guide.md#7-sécurité-et-partage-du-dossier))
- Les **comptes** sont **propres à chaque navigateur** ; le **dossier OneDrive** se choisit **une fois par poste**.
- Un **mot de passe perdu** se **réinitialise** : il n'est pas récupérable.
- Une **modification hors ligne n'est pas perdue** : elle attend dans l'application et part au retour de l'accès.
- Aucun e-mail n'est envoyé : les notifications restent dans l'application.
