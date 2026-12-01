# Gouvernance

Risques et opportunités, décisions, demandes de changement, comités de pilotage, alertes et historique. Règles métier **pures** dans `src/modules/governance/`, services orchestrés (droit → validation → transaction → audit), dépôts dans `src/data/repositories/`, assemblage dans `src/composition/governance.js`.

## Données

| Fichier          | Collection       | Contenu                                                                          |
| ---------------- | ---------------- | -------------------------------------------------------------------------------- |
| `risks.json`     | `risks`          | Risques et opportunités (actions intégrées : `actions[]`)                        |
| `decisions.json` | `decisions`      | Décisions (versionnées : `version`, `rootId`, `previousId`, `supersededById`)    |
|                  | `changeRequests` | Demandes de changement et analyse d'impact (`evaluation`)                        |
|                  | `meetings`       | Comités de pilotage (ordre du jour, participants, actions, pièces par référence) |
|                  | `alertAcks`      | Acquittements d'alertes partagés (qui, quand, motif, empreinte)                  |
| `settings.json`  | `governance`     | Un enregistrement `matrix` : échelles, niveaux, niveau d'alerte, délais          |
| `audit.json`     | `entries`        | Journal partagé ; les entrées de gouvernance portent `projectId`                 |

Les champs `criticality`, `status`, `projectId`, `subject`/`title` sont lus par les indicateurs du portefeuille (`project-kpis.js`) : ne pas les renommer. Les collections ont été ajoutées à des fichiers existants (champs optionnels, lecture `?? []`) : aucun changement de version de schéma n'a été nécessaire.

## Règles métier

- **Criticité = probabilité × impact** (entiers dans l'échelle). Le niveau (faible/moyen/élevé/critique par défaut, seuils 1/5/10/15) est **dérivé** des seuils configurables : modifier un seuil ne réécrit aucun risque. Réduire une échelle est refusé si un risque non clos utilise un niveau supprimé.
- Stratégies : menace → éviter, réduire, transférer, accepter ; opportunité → exploiter, partager, accepter.
- Un risque **clos** reste consultable (motif obligatoire) mais n'est plus modifiable tant qu'il n'est pas rouvert (motif obligatoire).
- Une **action** exige un responsable et une échéance.
- **Décision** : en attente / approuvée / rejetée / reportée. Approuvée ou rejetée ⇒ immuable (contrôle dans la transaction, sur la version la plus récente du fichier) ; une **nouvelle version** (en attente, chaînée) la remplace ; l'ancienne ne reçoit que le lien `supersededById`. Une décision reportée reste modifiable et exige une nouvelle date d'examen.
- **Demande de changement** : brouillon → soumise → évaluée → approuvée / rejetée / reportée / annulée. Les cinq dimensions (périmètre, planning, budget, risques, qualité) doivent être renseignées avant toute décision ; la décision crée la décision liée **dans la même écriture**. Une demande approuvée documente l'impact : aucune modification automatique du projet.
- **Comité** : un comité clos exige un compte rendu et n'est plus modifiable. Pièces jointes = références (nom + lien http/https) ; aucun fichier n'est copié.

## Alertes

Calculées à la volée (`alert-service.js`) pour les projets visibles et non clos : risque critique, revue dépassée, action en retard ou proche, décision en attente (> 7 j par défaut), décision reportée à réexaminer, demande de changement sans traitement, dépassement budgétaire, projet en retard, tâches en retard.

**Acquittement partagé** (`alerts.acknowledge`, Gestionnaire/Administrateur) : motif obligatoire, enregistré dans `decisions.json › alertAcks` et journalisé (`alert.acknowledge`). Il est lié à l'**empreinte** de l'alerte (criticité, date d'échéance, version…) : si la situation change (criticité qui augmente, échéance repoussée…), l'alerte **réapparaît**. Les alertes acquittées restent visibles dans la section « acquittées » : une alerte critique n'est jamais masquée silencieusement. Une notification s'affiche quand le nombre d'alertes critiques augmente.

## Écrans

`#/projets/:id/gouvernance/{risques|matrice|actions|decisions|changements|comite|historique}`, `#/alertes`, `#/parametres/gouvernance` (Administrateur).

## Limites connues

- Pas de compteur d'alertes dans le menu (notification + page Alertes seulement).
- Pas de page de détail par élément (modales et cartes).
- Le journal affiche l'identifiant de l'auteur, pas son nom.
- Les acquittements s'accumulent (un par acquittement) ; pas de purge.
