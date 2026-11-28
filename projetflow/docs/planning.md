# Planning : tâches, jalons, dépendances, Gantt, Kanban, PERT, calendrier

Accès : fiche projet → onglets **Planning** ou **Tâches** → vues, ou directement `#/projets/<id>/planning/<vue>` avec `gantt`, `kanban`, `pert`, `calendrier`, `tableau`, `baseline`. Modèle documenté dans `src/data/schemas/tasks.schema.json` (cohérence vérifiée par test).

## Modèle (`tasks.json`)

- **Tâche** : `name`, `kind` (`task` ou `phase`), `parentId` (phase), `mode` (`auto` ou `manual`), `durationDays` (jours ouvrés), `start`/`end` (dates ISO **enregistrées**), `constraint`, `dependencies [{ taskId, type, lagDays }]`, `assigneeId`, `status` (code du workflow), `priority`, `progress`, `actualStart/End`, `labels`.
- **Phase** : tâche de synthèse ; dates et avancement **cumulés depuis ses tâches** (avancement pondéré par la durée), jamais saisis ; sans dépendance.
- **Jalon** : nœud de durée nulle, `date`, `phaseId`, `ownerId`, `status`, `dependencies`.
- **Baseline** : instantané `{ taskId, start, end, durationDays }` + `{ milestoneId, date }` ; 3 actives au plus par projet (la plus ancienne est retirée par suppression logique).

## Planification des dates

- **Auto** (défaut) : les dates sont recalculées à chaque modification (dès que possible, d'après prédécesseurs, décalages, contraintes et calendrier) puis **enregistrées**, donc lisibles partout sans recalcul.
- **Manuel** : dates fixes (début obligatoire). Si elles violent une dépendance, c'est signalé (jamais corrigé en silence).
- Glisser une barre du Gantt (ou ses flèches au clavier) passe la tâche en **manuel** ; ses successeurs automatiques suivent.
- **Dépendances** : FS (fin→début), SS, FF, SF, décalage en jours ouvrés (négatif = avance). Validées **avant** écriture : auto-dépendance, doublon, cible absente ou supprimée, autre projet, phase, type/décalage invalides, **cycle** (message « A → B → C → A »). Une dépendance refusée n'écrit rien.
- **Contraintes** : dès que possible (défaut), début au plus tôt (`snet`), fin au plus tard (`fnlt`), début impératif (`mso`, aucune marge).
- **Calendrier ouvré** : lundi–vendredi moins les jours fériés (Réglages du planning). Après un nouveau jour férié, « Recalculer le planning » met les projets à jour.

## Chemin critique (CPM) et PERT

Passe avant (début/fin au plus tôt), puis passe arrière (au plus tard) ; marge totale = début au plus tard − début au plus tôt (jours ouvrés) ; **critique = marge ≤ 0**. Sans échéance imposée, la fin du projet est la fin au plus tôt la plus tardive. Une contrainte « fin au plus tard » impossible donne une marge négative (anomalie `constraint-violated`). Les tâches isolées ont une grande marge.

## Anomalies détectées

`cycle`, `start-after-end`, `duration-mismatch`, `dependency-violated`, `constraint-violated`, `late` (échéance dépassée et tâche non terminée), `milestone-late`, `outside-project` (hors période du projet). Affichées en tête du planning (texte, jamais par la couleur seule).

## Gantt

- Échelles jour / semaine / mois / trimestre, zoom ×0,5 à ×4, défilement ; phases en accolade, tâches avec avancement superposé, **jalons en losange**, liens orthogonaux fléchés, **chemin critique** en contour épais + mention « CP » ; info-bulle au survol **et au focus**.
- **Virtualisé** : seules les lignes visibles (plus un tampon) sont dessinées ; le nombre de nœuds SVG reste borné (< 60 pour 300 tâches).
- **Édition directe** (Gestionnaire/Administrateur) : glisser la barre (déplacement) ou sa poignée (durée). **Clavier** : Tab pour parcourir, ←/→ = ±1 jour ouvré, Maj+←/→ = durée, Entrée valide, Échap annule ; l'annonce est lue par les lecteurs d'écran. Le **tableau** est l'alternative textuelle complète (création, modification, duplication, suppression).

## Kanban

Colonnes = statuts du workflow (réglables par l'Administrateur : code, libellé, catégorie à faire/en cours/terminé, limite WIP). Cartes : responsable, priorité, échéance, avancement, étiquettes ; compteurs ; filtres. Déplacement par **glisser-déposer** ou par la liste « Déplacer vers… » (clavier, tactile). Règles : vers « Terminé » → avancement 100 % et fin réelle ; vers une colonne active → début réel (depuis « À faire ») ; réouverture → fin réelle retirée. Une limite WIP dépassée avertit sans bloquer.

## Droits et journal

- Lecture : `projects.read` (projets visibles). Toute écriture : `tasks.manage` (Gestionnaire, Administrateur) ; réglages (workflow, jours fériés) : `settings.global.update` (Administrateur).
- Journal (aussi dans `audit.json`) : `task.create/update/delete/duplicate`, `milestone.create/update/delete`, `baseline.create`, `schedule.recompute` (une entrée par recalcul : nombre et identifiants des éléments déplacés), `workflow.update`, `holiday.create/delete`.
- **Une action = une transaction** : modification + contrôle des dépendances + recalcul des successeurs et des phases + une seule écriture de `tasks.json`.

## Limites connues

- `tasks.json` est un fichier unique : des modifications simultanées de deux postes passent par la fusion par entité et par champ ; deux personnes qui modifient le même champ d'une même tâche créent un conflit à résoudre (jamais d'écrasement).
- Un seul responsable par tâche ; pas de calendrier par ressource, pas de nivellement des charges.
- Phases : une seule profondeur, pas de dépendances sur une phase.
- L'avancement du **projet** reste saisi à la main ; le planning n'y écrit rien.
- PERT limité à 400 éléments (au-delà, filtrer par phase).
