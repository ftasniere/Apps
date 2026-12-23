# Stratégie de développement

Analyse du cahier des charges v1.0. Documents liés :
[interfaces et fonctionnalités](01-interfaces-fonctionnalites.md) ·
[données JSON et base démo](02-donnees-json.md) ·
[algorithmes](03-algorithmes.md)

## 1. Verdict de faisabilité

L'architecture imposée (HTML en `file://`, JSON sur partage, sans serveur) est **réalisable pour le fonctionnel**,
mais **trois exigences ne peuvent pas être garanties au sens strict**. Le commanditaire doit les arbitrer (§21.7).

| Exigence | Ce qui est possible | Ce qui ne l'est pas |
|---|---|---|
| Droits (§4) | Contrôle dans l'application, à chaque opération | Empêcher un utilisateur ayant accès au partage d'ouvrir ou modifier un JSON hors de l'application |
| Authentification, chiffrement (§3) | Mots de passe dérivés, données personnelles chiffrées, fichiers illisibles sans mot de passe | Blocage après 5 essais contre une attaque sur les fichiers copiés ; cloisonnement fort entre utilisateurs qui partagent la même clé |
| Verrous (§15, critère bloquant) | Verrou coopératif fiable en usage normal, et **aucun écrasement silencieux** quoi qu'il arrive | Exclusion mutuelle prouvée : le navigateur n'offre pas de « créer seulement si absent » sur un partage |

Conséquences :

- **Droits** : les droits Windows (NTFS) sur le partage sont la seule barrière réelle. Ils peuvent au moins réserver
  l'écriture de la configuration au groupe des administrateurs.
- **Verrous** : la sécurité des données ne doit pas reposer sur le verrou. Elle repose sur des **fichiers jamais réécrits**
  (une version = un nouveau fichier). Le verrou évite les conflits ; le versionnement les rattrape.

## 2. Contraintes techniques vérifiées

Test dans Chromium 159 sous Linux, page ouverte en `file://` (à refaire sous Windows avec Chrome et Edge).

| Capacité | Résultat | Conséquence |
|---|---|---|
| `showDirectoryPicker` | présent | Accès au dossier par choix explicite de l'utilisateur |
| Web Crypto (AES-GCM) | disponible | Chiffrement côté navigateur possible |
| IndexedDB, Web Locks, BroadcastChannel | disponibles | Cache local, coordination entre onglets d'un même poste |
| Modules ES (`type="module"`) | **bloqués** | Livraison en script classique, assemblé à la construction |
| `fetch` d'un fichier local | **bloqué** | Aucune ressource chargée par `fetch` : tout est intégré |
| Worker créé depuis un Blob | fonctionne | Index, imports et calculs hors du fil d'affichage |

Côté Windows, le client SMB met en cache le contenu des répertoires et les informations de fichiers pendant 10 s,
et les « fichier introuvable » pendant 5 s, en l'absence de bail de répertoire
([Microsoft Learn](https://learn.microsoft.com/windows-server/administration/performance-tuning/role/file-server/)).
Un poste peut donc voir avec retard ce qu'un autre vient d'écrire. Ce délai réel est la première mesure du prototype.

## 3. Écarts avec le cahier des charges, à valider

| § | Demande | Proposition |
|---|---|---|
| 2.3 | `fiches.json`, `commentaires.json` uniques | Un dossier par fiche, un fichier par version. Un fichier unique partagé par 50 personnes perdrait des données |
| 2.4, 12.2 | Saisir le **chemin** du répertoire | Le navigateur ne donne pas les chemins : bouton « Choisir le dossier », contrôle par identifiant de dépôt, chemin affiché à titre indicatif |
| 7.9 | Répertoire surveillé | Scrutation périodique, seulement tant qu'un utilisateur habilité a l'application ouverte |
| 15 | Verrou exclusif | Verrou coopératif + détection et résolution des conflits |
| 16.3 | Smartphones et tablettes | Interface responsive, mais l'environnement exigé est Windows : l'accès au partage depuis un mobile n'est pas visé |

Si le commanditaire refuse ces limites, deux alternatives (aucune n'est engagée sans son accord) :

1. **Petit service sur le serveur** (API + SQLite) : droits réels, transactions, vrais verrous. C'est la solution la plus solide.
2. **Plateforme existante** (SharePoint / Power Platform) : sécurité et concurrence fournies, modèle moins libre.

L'accès aux données est isolé derrière une interface `Depot` : passer à l'alternative 1 ne remplacerait que cette couche.

## 4. Architecture logicielle

```text
Interface (écrans, composants, thèmes, aide)
Services métier (fiches, droits, recherche, workflow, imports, exports, tableaux de bord)
Moteurs purs (filtres, formules, jointures, agrégats, dates) : testables sans navigateur
Depot : versions, verrous, index, journal, chiffrement
Adaptateurs : FileSystemDepot (production) | MemoireDepot (tests, simulation de latence SMB)
```

| Sujet | Choix proposé |
|---|---|
| Langage | TypeScript |
| Interface | Preact, CSS à variables (thèmes et couleurs administrables), icônes SVG intégrées |
| Construction | esbuild, sortie en un seul `index.html` à script classique |
| Fichiers | SheetJS (XLSX, XLS), PapaParse (CSV, TXT), js-yaml, `DOMParser` (XML), fflate (ZIP) |
| Graphiques | ECharts (tous les types demandés, combinés compris) |
| Tests | Vitest (moteurs), Playwright avec plusieurs contextes (multi-utilisateur) |

La version de SheetJS publiée sur npm est ancienne et signalée vulnérable : la prendre sur le site de l'éditeur.
Toutes les bibliothèques sont intégrées au livrable : aucun accès Internet à l'exécution.

## 5. Phases

Chaque phase se termine par des tests automatisés et une démonstration sur la base démo.

| Phase | Contenu | Condition de sortie |
|---|---|---|
| **P0 Prototype** | Accès dossier, lecture/écriture, versions, verrou, conflits, chiffrement | Critères ci-dessous, décision du commanditaire |
| P1 Socle | Dépôt, comptes, profils, droits, journal, coque de l'interface | Tests §20.1, 20.2 |
| P2 Fiches | Métadonnées, familles, listes, fiche, recherche, tableau | Tests §20.3, 20.4 |
| P3 Suivi | Statuts, actions, commentaires, pièces jointes, échéances, calendrier | Tests §20.7, 20.8 |
| P4 Échanges | Imports, exports, modèles, répertoire surveillé | Tests §20.5, 20.6 |
| P5 Restitution | Tableaux de bord, champs calculés avancés, relations multi-sources | Tests §20.9 |
| P6 Exploitation | Sauvegarde, restauration, rétention, aide, guides, recette | Tests §20.10, 20.11 |

La sauvegarde minimale (copie vérifiée) est avancée en P1 pour protéger les données pendant le développement.

### Critères du prototype P0 (sur postes Windows et partage réels)

| # | Essai | Réussite proposée |
|---|---|---|
| 1 | Ouverture en `file://`, depuis le partage et depuis le poste | Chrome et Edge |
| 2 | Choix du dossier puis réouverture du navigateur | Au plus un clic pour retrouver l'accès |
| 3 | Politiques d'entreprise (accès aux fichiers) | Écriture autorisée sur les postes cibles |
| 4 | Délai de visibilité d'un fichier écrit par un autre poste | Mesuré (médiane, 99e centile) |
| 5 | 2 à 10 postes demandent le même verrou, 1 000 essais | 0 double attribution observée |
| 6 | Écritures concurrentes forcées sur une fiche | 100 % des conflits détectés, 0 version perdue |
| 7 | Coupure réseau et fermeture du navigateur pendant l'écriture | Aucun fichier corrompu pris pour valide, saisie récupérable |
| 8 | 50 sessions simulées, 10 000 fiches | Temps mesurés face aux objectifs |

### Objectifs de performance proposés (§17)

Hypothèse de volume à confirmer : 10 000 fiches, 100 métadonnées, 50 connectés, 10 écritures simultanées.

| Opération | Objectif |
|---|---|
| Ouverture (cache local présent / absent) | < 5 s / < 30 s |
| Affichage d'une fiche | < 1 s |
| Recherche ou filtre | < 0,5 s |
| Enregistrement | < 3 s |
| Prise de verrou | < 1 s affiché, confirmation en arrière-plan |
| Tableau de bord | < 3 s |
| Import ou export de 5 000 lignes | < 60 s |

## 6. Points à clarifier avec le commanditaire

1. **Rôle du Gestionnaire** : le cahier ne dit pas ce qu'il peut faire. Une matrice est proposée dans le document 01.
2. **Modèle de menace** : les utilisateurs du partage sont-ils considérés comme de confiance ?
3. **Connexion** (§3.3) : champ identifiant *et* liste par profil ? Une liste expose les comptes avant connexion ; un champ seul est préférable.
4. **Icône de profil** (§3.5) : simple affichage (puisque les droits s'additionnent) ou changement de profil actif ?
5. **Données personnelles** : quelles métadonnées ? Il faut une propriété « sensible ».
6. Propriétés manquantes au §5.3 : « historisée » (§5.11), « sensible », « calculée » (§5.10).
7. **Doublons à l'import** : quelle clé par défaut ?
8. **Rétention** : durées, catégories, et purge de l'historique et des sauvegardes.
9. Volumes réels, et type de serveur du partage (Windows Server, NAS, DFS, fichiers hors connexion).

## 7. Décisions et avancement

Propositions validées par le demandeur : utilisateurs du partage considérés comme de confiance, verrou coopératif
avec versions, écarts du §3, matrice des opérations du document 01, hypothèses de volume.
Les autres points du §6 restent ouverts.

Le prototype P0 est développé : [mode d'emploi et protocole d'essai](04-prototype.md).
Reste à l'exécuter sur les postes Windows et le partage réel, puis à décider de la suite.
