# Portefeuille et rapports

Consolidation de plusieurs projets : portefeuilles, programmes, initiatives, directions, objectifs stratégiques, priorisation, rapports et exports. Règles **pures** dans `src/modules/portfolio/` et `src/modules/reports/`, services orchestrés, dépôts dans `src/data/repositories/`, assemblage dans `src/composition/portfolio.js`.

## Données (`portfolio.json`, schéma v2 : `src/data/schemas/portfolio.schema.json`)

| Collection                              | Contenu                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `portfolios`, `programs`, `initiatives` | Hiérarchie portefeuille → programme → initiative                                                                                         |
| `directions`, `strategicObjectives`     | Référentiels (Administrateur) ; poids d'un objectif de 1 à 10                                                                            |
| `portfolioEntries`                      | **Un rattachement par projet** : portefeuille, programme, initiative, direction, objectifs, scores (valeur, complexité, urgence : 1 à 5) |
| `scoring`                               | Poids de la matrice de priorisation (un enregistrement)                                                                                  |
| `savedViews`                            | Filtres enregistrés (personnels ou partagés)                                                                                             |
| `snapshots`                             | Situations figées (60 au maximum) pour comparer des périodes                                                                             |

**Aucune donnée projet n'est dupliquée** : `projects.json` n'est jamais modifié par un rattachement, et tous les agrégats sont recalculés à partir des projets visibles. Migration v1 → v2 (`portfolio-v1-to-v2.js`) : en mémoire à la lecture, idempotente ; les programmes et rattachements existants sont rattachés à un portefeuille « Portefeuille principal ».

## Indicateurs (`portfolio-kpis.js`)

Calculés sur les projets visibles du profil, hors supprimés ; les archivés sont comptés à part et exclus des totaux.

- **Par statut**, **budget** prévu / engagé / consommé / **restant** (prévu − consommé) et **écart** (prévu − engagé), par devise (jamais mélangées).
- **Avancement moyen pondéré** (projets non clos) : pondéré par le budget prévu (une seule devise), sinon par la durée prévue, sinon à poids égaux ; la base est indiquée.
- **En retard**, **à risque** : mêmes définitions que le tableau de bord des projets. **Risques critiques** : seuil de la matrice de gouvernance. **Décisions en attente.**
- **Jalons** : réalisés ÷ échus (échéance atteinte ou jalon déjà atteint) ; « réalisé » = statut de catégorie « Terminé » du workflow.
- **Charge des ressources** : jours restants (durée × (1 − avancement)) des tâches ouvertes de projets non clos, par personne ; capacité = 4 semaines de jours ouvrés de l'organisation ; surcharge au-delà de 100 %. C'est une estimation, pas un plan de ressources.
- **Valeur stratégique cumulée** : somme des poids des objectifs actifs liés aux projets ouverts.

## Priorisation (`priorization-service.js`)

Score de 0 à 100 = somme pondérée de cinq critères (poids configurables, total 100) : **valeur**, **complexité**, **urgence** saisies (1–5) ; **risque** calculé (criticité maximale des risques ouverts rapportée à l'échelle de la matrice) ; **budget** calculé (tranche relative du budget prévu). Complexité, risque et budget sont inversés (moins = mieux). Un score non saisi vaut 3 et est signalé « non saisi ». Égalité : ordre alphabétique.

## Filtres, vues et comparaison

Critères cumulatifs : portefeuille, programme, direction, année (début prévu), statuts, responsable, niveau de risque, objectif, projets non rattachés, recherche. Regroupements : direction, programme, portefeuille, année, statut, responsable, risque. Les filtres s'enregistrent (personnels ou partagés ; suppression par l'auteur ou un Administrateur).

L'historique n'étant pas reconstructible a posteriori, la **comparaison entre périodes** repose sur des **situations figées** (`Figer la situation actuelle`) : deux situations, ou une situation contre la situation actuelle (même périmètre). Écarts absolus avec tendance en texte (▲ ▼ =).

## Rapports et exports (`report-service.js`, `export-service.js`)

Quatre rapports (avancement, risques, budget, décisions) générés à la volée : indicateurs, graphiques, tableaux. Exports :

- **CSV** : Excel français (`;`, virgule décimale, UTF-8 avec BOM, CRLF, formules neutralisées), premier tableau ou tableau choisi.
- **JSON** : rapport complet, valeurs brutes (montants en centimes).
- **PDF** : fichier **généré par l'application** (`pdf-writer.js`, sans dépendance) : A4, Helvetica (WinAnsi), indicateurs, graphiques en barres vectoriels, tableaux paginés à en-tête répété, numéros de page. Mise en page sobre ; caractères hors WinAnsi remplacés par « ? ».

Chaque export est journalisé (`report.export` : rapport, format, lignes, filtres, profil) et recopié dans `audit.json`.

## Droits

Consultation, rapports et exports : tous les profils, **limités aux projets que le profil peut consulter** (les agrégats d'un Utilisateur excluent les projets réservés aux gestionnaires). `portfolio.manage` (Gestionnaire, Administrateur) : portefeuilles, programmes, initiatives, rattachements, scores, poids, vues, situations. Directions et objectifs stratégiques : Administrateur. L'Utilisateur n'a pas de compte : ses exports sont journalisés avec le profil « user ».

## Écrans

`#/portefeuille` (tableau de bord exécutif), `#/portefeuille/liste`, `#/portefeuille/:id`, `#/portefeuille/priorisation`, `#/portefeuille/cartographie`, `#/rapports`, `#/rapports/exports`.

**Graphiques** : SVG inline ; chaque graphique a un titre, une description, un nom accessible par élément, un tableau équivalent repliable, une navigation aux flèches (un seul arrêt de tabulation), les valeurs en texte (jamais la couleur seule).

## Hors ligne et performance

Les lectures viennent de la copie locale, les rapports et exports restent possibles ; les écritures sont mises en file puis rejouées. Les agrégats sont calculés en une passe sur chaque collection (test : 500 projets, 10 000 tâches, 2 000 risques en moins d'une seconde).

## Limites

- Pas d'historique reconstitué : seules les situations figées permettent de comparer.
- Un seul rattachement par projet ; un projet archivé ne peut plus être rattaché.
- Une situation figée par un Gestionnaire couvre tous les projets ; comparée par un Utilisateur à la situation actuelle, elle l'est à son périmètre visible.
- Les graphiques PDF se limitent aux barres horizontales.
