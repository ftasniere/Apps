# Gestion des projets

## Modèle (`projects.json`)

Documenté en JSON Schema dans `src/data/schemas/projects.schema.json` ; la validation d'exécution est faite par `project-validator.js` (cohérence des deux vérifiée par test).

| Groupe                   | Champs                                                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Identité                 | `id` (`prj_…`), `code` (unique, insensible à la casse), `name`, `description`                                                     |
| Pilotage                 | `status`, `phase`, `priority`, `health`, `progress` (0–100, saisi tant que les tâches n'existent pas), `visibility`               |
| Personnes                | `sponsorId`, `managerId`, `team: [{ resourceId, role }]` : identifiants de `resources.json`                                       |
| Dates (ISO `AAAA-MM-JJ`) | `plannedStart`, `plannedEnd`, `actualStart`, `actualEnd`                                                                          |
| Budget                   | `budget: { planned, committed, spent }`, chacun `{ amountMinor, currency }` (centimes entiers ≥ 0, une seule devise par projet)   |
| Cadrage                  | `objectives[]`, `benefits[]`, `scope`, `exclusions[]`, `deliverables[{ id, name, dueDate? }]`, `acceptanceCriteria[{ id, text }]` |
| Extensible               | `custom: { clé: valeur }` ; définitions dans `settings.json › customFields`                                                       |
| Traçabilité              | `createdAt/By`, `updatedAt/By`, `archivedAt`, `deletedAt/By/Reason`, `duplicatedFrom`                                             |

**Statuts** : Idée, Étude, Validation, Lancé, En cours, En pause, En risque, Clôturé, Annulé, Archivé. « Archivé » n'est atteint que par l'action **Archiver**, possible uniquement depuis Clôturé ou Annulé ; un projet archivé est en lecture seule. **Priorités** : Faible, Moyenne, Haute, Critique. **Santé** : Vert, Orange, Rouge. **Phases** : Démarrage, Initialisation, Réalisation, Clôture.

## Droits

| Action                                                             |     Utilisateur      | Gestionnaire | Administrateur |
| ------------------------------------------------------------------ | :------------------: | :----------: | :------------: |
| Consulter / lister / exporter (`projects.read`, `projects.export`) | ✔ (projets visibles) |      ✔       |       ✔        |
| Créer, modifier, dupliquer (`projects.create`, `projects.update`)  |          ✘           |      ✔       |       ✔        |
| Archiver (`projects.archive`)                                      |          ✘           |      ✔       |       ✔        |
| Supprimer logiquement (`projects.delete`)                          |          ✘           |      ✘       |       ✔        |
| Historique d'un projet (`audit.read`)                              |          ✘           |      ✔       |       ✔        |
| Définir les champs personnalisés (`settings.global.update`)        |          ✘           |      ✘       |       ✔        |

Un projet de visibilité `managers` est invisible (et répond « introuvable ») pour le profil Utilisateur, y compris dans les exports et les indicateurs. Les droits sont vérifiés par le service avant toute lecture ou écriture, jamais seulement par l'interface.

## Indicateurs

| Indicateur               | Définition                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| Nombre de projets        | Hors supprimés et archivés ; les archivés sont comptés à part                                          |
| Par statut               | Un compteur pour chacun des 10 statuts (supprimés exclus)                                              |
| En retard                | `plannedEnd` strictement dépassée, projet non clos (ni Clôturé, Annulé, Archivé)                       |
| À risque                 | Statut « En risque » ou santé rouge, projet non clos                                                   |
| Budget engagé / consommé | Sommes de `committed` / `spent`, par devise, hors archivés                                             |
| Écart budget             | `prévu − engagé` par devise (négatif = dépassement)                                                    |
| Avancement moyen         | Moyenne de `progress` des projets non clos                                                             |
| Risques critiques        | Risques non supprimés ni clos du projet dont `criticality ≥ 15` ; **0** tant que `risks.json` est vide |
| Décisions en attente     | Décisions non supprimées au statut `pending` ; **0** tant que `decisions.json` est vide                |

Les devises ne sont jamais additionnées entre elles.

## Journal d'audit

`project.create`, `project.update` (anciennes et nouvelles valeurs des seuls champs modifiés), `project.duplicate`, `project.archive`, `project.delete` (avec motif), `project.export`, `resource.create`, `customfield.create`, `customfield.update`. Ces entrées sont gardées dans la file locale **et** ajoutées à `audit.json` sur OneDrive (ajout seul, sans conflit) : l'onglet **Historique** est donc partagé entre postes. Les événements de sécurité et de synchronisation restent locaux.

## Export

- **JSON** : enveloppe `{ source, exportedAt, count, projects }`.
- **CSV** : séparateur `;`, UTF-8 avec BOM (Excel), virgule décimale, dates ISO, colonnes `Budget prévu / engagé / consommé / Écart` et `Devise`. Les textes commençant par `=`, `+`, `-` ou `@` sont préfixés d'une apostrophe (injection de formules).
- Les exports reprennent les filtres et le tri affichés, se limitent aux projets visibles et sont journalisés. Téléchargement local : rien n'est écrit sur OneDrive.

## Fiche projet

Dix onglets : Synthèse, Cadrage, Planning, Tâches, Budget, Risques, Équipe, Documents, Décisions, Historique. Planning (jalons), Tâches, Risques, Documents et Décisions affichent en **lecture seule** les éléments de `tasks.json`, `risks.json`, `documents.json` et `decisions.json` liés par `projectId` (vides tant que ces modules n'existent pas). Un lien direct est possible : `#/projets/<id>/<onglet>`.

## Limites connues

- **Code en double entre postes** : deux Gestionnaires créant un projet en même temps sur deux postes peuvent produire le même code (identifiants différents, donc pas de conflit de fusion). L'unicité est contrôlée à l'écriture sur la version la plus récente du fichier ; un doublon créé en parallèle est signalé en tête de la liste.
- L'avancement est saisi à la main jusqu'au module Tâches.
- Les statuts, priorités et phases sont des listes fixes dans le code (libellés français) ; leur paramétrage viendra avec le lot Paramétrage.
- Pagination côté client (le fichier est entièrement chargé en mémoire) : pages de 20, « Afficher plus ».
