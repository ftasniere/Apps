# Interfaces et fonctionnalités

U = Utilisateur, G = Gestionnaire, A = Administrateur.

## 1. Interfaces générales

| Code | Écran | Contenu principal | Accès | § |
|---|---|---|---|---|
| E01 | Ouverture du dépôt | Choix du dossier, autorisation, initialisation, contrôle de version | tous | 2.4 |
| E02 | Connexion | Identifiant, mot de passe, message de blocage | tous | 3.3 |
| E03 | Mon compte | Profils, mot de passe, thème, préférences | tous | 3.2, 3.5, 16.2 |
| E04 | Accueil | Échéances proches et en retard, fiches récentes, raccourcis | tous | 10.9, 10.10 |
| E05 | Recherche | Filtres rapides, constructeur ET/OU, filtres enregistrés | tous | 9.1 à 9.4 |
| E06 | Résultats | Tri, colonnes, pagination, sélection, export | tous | 9.5, 9.6, 8 |
| E07 | Fiche | Onglets de familles, précédent/suivant, verrou | tous | 9.7, 6.2 |
| E07a | Panneau Actions et statut | Étapier, actions possibles, annulation | selon droits | 10.1 à 10.5 |
| E07b | Panneau Commentaires | Chronologie, une pièce jointe par commentaire | selon droits | 10.6, 10.7 |
| E07c | Panneau Échéances | Liste, alertes | selon droits | 10.8 |
| E07d | Panneau Historique | Historique métier et valeurs | selon droits | 5.11, 14.1 |
| E07e | Panneau Fiches liées | Liens, navigation | selon droits | 5.12 |
| E08 | Calendrier | Jour, semaine, mois | tous | 10.11 |
| E09 | Tableaux de bord | Indicateurs, tableaux, graphiques, filtres, période | par profil | 11 |
| E10 | Import | Fichier, matrice, prévisualisation, doublons, compte rendu | G, A | 7 |
| E11 | Résolution de conflit | Comparaison champ par champ | auteur de la saisie | 15.5 |
| E12 | Saisies en attente | Brouillons conservés | tous | 15.4 |
| E13 | Aide contextuelle | Panneau latéral par écran | tous | 12.5 |

## 2. Administration (A)

| Code | Écran | Fonctions clés | § |
|---|---|---|---|
| A01 | Utilisateurs | Créer, désactiver, réinitialiser, débloquer | 3.2 |
| A02 | Profils et droits | Matrice métadonnée × profil, opérations, tableaux de bord | 4 |
| A03 | Métadonnées | Propriétés, types, composants, conversion, formules | 5.3 à 5.10 |
| A04 | Familles et disposition | Onglets, ordre, formats, visibilité | 6 |
| A05 | Listes de valeurs | Ajouter, désactiver, remplacer | 5.8 |
| A06 | Sources de données | Format, modèle, règles de doublons, traitement, nommage, archivage | 7.2, 7.10, 7.12 |
| A07 | Matrices de correspondance | Champ source → métadonnée | 7.4 |
| A08 | Modèles d'import | Configurations réutilisables | 7.11 |
| A09 | Modèles d'export | Formats, colonnes, nommage | 8 |
| A10 | Relations entre sources | Jointures, conditions, aperçu | 5.12 |
| A11 | Restitution | Tableau par défaut, filtres rapides et partagés, pagination | 9.3 à 9.5 |
| A12 | Statuts et transitions | Ordre, couleur, transitions | 10.1, 10.2 |
| A13 | Actions | Statut induit, icône, ordre | 10.3 |
| A14 | Tableaux de bord | Éditeur de blocs, accès | 11 |
| A15 | Jours fériés | Calendriers | 11.4 |
| A16 | Paramètres généraux | Durées, tailles, rétention, logo, couleurs | 12.2, 12.4 |
| A17 | Configuration | Export et import (sans données métier) | 12.3 |
| A18 | Corbeille | Restaurer fiches et métadonnées | 5.9 |
| A19 | Sauvegarde et restauration | Créer, vérifier, restaurer | 13 |
| A20 | Journal | Consultation, filtres | 14.2 |
| A21 | Diagnostic | Accès, latence, verrous actifs, conflits ouverts | 15.6, 21 |

## 3. Matrice des opérations proposée (à valider)

| Opération | U | G | A |
|---|:-:|:-:|:-:|
| Consulter, rechercher, exporter (selon droits de lecture) | ✓ | ✓ | ✓ |
| Modifier une fiche (selon droits d'écriture) | ✓ | ✓ | ✓ |
| Créer une fiche, réaliser une action, commenter | ✓ | ✓ | ✓ |
| Modifier ou supprimer le commentaire d'autrui |  | ✓ | ✓ |
| Annuler une action, supprimer une fiche |  | ✓ | ✓ |
| Importer, gérer les filtres partagés |  | ✓ | ✓ |
| Forcer un statut, restaurer, administrer |  |  | ✓ |

Les droits effectifs sont l'union des profils (§3.4). Ces opérations seront configurables dans A02.

## 4. Catalogue des fonctionnalités

| Domaine | Fonctionnalités | Phase |
|---|---|---|
| Dépôt | Sélection, initialisation, versions, journal, synchronisation, cache, diagnostic | P0-P1 |
| Sécurité | Comptes, dérivation de mot de passe, chiffrement, blocage, déconnexion automatique, changement et réinitialisation | P1 |
| Droits | Union de profils, droits par métadonnée, par tableau de bord, par opération | P1 |
| Modèle | 12 types extensibles, composants, familles, listes, obligatoires, formats, conversion | P2 |
| Fiches | Identifiant, création, modification, verrou, conflit, suppression logique, restauration, historique, liens | P2 |
| Recherche | Modes exact / début / contient, groupes imbriqués, filtres enregistrés et rapides | P2 |
| Tableau | Tri, largeur, ordre et masquage des colonnes, préférences personnelles, pagination, « tout » virtualisé | P2 |
| Suivi | Statuts, transitions, actions, annulation, chronologie, commentaires, pièces jointes, échéances, alertes, calendrier | P3 |
| Imports | 7 formats, modèle, matrices, prévisualisation, doublons, rejets, désactivation encadrée, archivage, surveillance | P4 |
| Exports | XLSX, XLS, CSV, filtres, tri, droits, colonnes, modèles, nommage | P4 |
| Restitution | 7 types de graphiques, 8 calculs, calculs de dates, périodes, filtres imposés | P5 |
| Relations | INNER, LEFT, RIGHT, FULL, conditions multiples, réutilisation | P5 |
| Exploitation | Sauvegarde, restauration, rétention, configuration, identité visuelle, aide | P1, P6 |

Exigences transverses à chaque écran : français, thèmes clair et sombre, responsive, clavier, contrastes,
libellés explicites, aide contextuelle, messages d'erreur avec cause et reprise, confirmation des suppressions.
