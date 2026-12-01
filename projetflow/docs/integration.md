# Intégration des modules

Navigation, liens, recherche, notifications et tableaux de bord communs aux modules Documentation, Communication, Météo, Méthodes, Planning et Gouvernance. **Aucune donnée n'est dupliquée** : un lien est une référence par identifiant portée par l'objet propriétaire ; libellés, statuts et dates sont relus à la source à chaque affichage. Les rôles ne protègent pas les données (voir `docs/security-review.md`).

## Composition

`src/composition/integration.js` branche chaque module comme **source** en lecture seule (projets visibles du profil, confidentialité des documents, statut des fiches méthode) et assemble : `entityLinks`, `search`, `notifications`, `projectDashboard`, `portfolioDashboard`. Un module désactivé par l'Administrateur n'alimente plus rien (aucune fausse alerte, aucun lien orphelin).

## Liens (`modules/links/`)

Douze types d'objets (projet, tâche, jalon, risque, décision, demande de changement, comité, document, communication, réunion, météo, fiche méthode) et leurs itinéraires d'ouverture ; `related(type, id)` regroupe les documents, communications, réunions, décisions, risques, tâches, jalons, comités, météos et fiches méthode liés (directs, ou « via » un document ou une communication commun) et les méthodes recommandées. `orphans()` signale les liens vers un objet supprimé ou inexistant ; `repair()` retire ceux des documents et communications. Le type historique « meeting » des documents désigne un comité de pilotage ; les communications l'utilisent pour une réunion de projet : l'identifiant tranche.

## Recherche globale (`core/global-search.js`, `modules/search/`)

Moteur générique (ET, OU, `-exclusion`, « expression exacte », score pondéré, extraits, mise en évidence insensible aux accents rendue en nœuds texte). Neuf types : projets, tâches, jalons, risques, décisions, documents, communications, réunions, fiches méthode. Aucun index stocké : le texte normalisé est mis en cache **par enregistrement lu**, donc toujours à jour. Résultat : type, projet, phase, statut, date, route d'ouverture directe (`?focus=type:id` met l'objet en évidence).

## Notifications (`core/notification-center.js`, `modules/notifications/`)

Collecteurs : alertes de projet (risques critiques, décisions en attente, actions en retard…), documents à valider ou publier, communications à valider ou diffuser, réunions à préparer (7 jours), actions de réunion en retard, météo à mettre à jour (35 jours), fiches méthode à revoir, événements internes, envois à confirmer. L'identifiant embarque une empreinte de l'état : un changement redevient « non lu ». « Lu », catégories masquées et journalisation (`notification.important`, une fois par empreinte) sont **locaux au poste**.

## Tableaux de bord (`modules/dashboard/`)

Projet : météo, documents en attente de validation, communications programmées, réunions à venir, décisions en attente, risques critiques, méthodes recommandées. Portefeuille : météo consolidée, projets rouges et orange, risques critiques, décisions en attente, documents et communications en retard (suit les filtres de l'écran). Seuils dans `dashboard-rules.js` (35 jours, 7 jours, 14 jours). Calculés à la lecture, jamais stockés.

## Interface

`ui/components/main-menu.js` (groupes Pilotage, Collaboration, Paramétrage ; repliable sur petit écran), `breadcrumb.js`, `global-search.js` (raccourci « / »), `notification-bell.js`, `contextual-actions.js` (« Liens et méthodes »), `recommendation-panel.js`, `focus-highlight.js`, pages `search-results.js` et `unified-notifications.js` (`/recherche`, `/notifications`). Le routeur lit `?clé=valeur` dans `ctx.query`. Contraste élevé : `prefers-contrast: more` (clair et sombre).

## Critères d'acceptation et preuves

| Critère                                                                                                              | Preuve (tests permanents)                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tous les modules sont accessibles depuis la navigation                                                               | `tests/integration/integration/shell-ui.test.js` (menu groupé), `tests/e2e/cross-module.spec.js`                                                                                |
| Les permissions sont respectées (menu et routes)                                                                     | `shell-ui.test.js` (Administrateur, Gestionnaire, Utilisateur), `tests/integration/security/route-guard.test.js`                                                                |
| Recherche globale sur tous les objets principaux, ouverture directe, filtres par type, termes en évidence            | `search.test.js`, `shell-ui.test.js`, `tests/unit/integration/global-search-core.test.js`, E2E transverse                                                                       |
| Liens entre modules (projet, document, communication, réunion, risque, décision, jalon, tâche, météo, fiche méthode) | `links.test.js`                                                                                                                                                                 |
| Recommandations méthodologiques contextuelles                                                                        | `links.test.js` (risque), `dashboards.test.js` (phase du projet), `tests/integration/methodology/recommendations.test.js`                                                       |
| Notifications unifiées (catégories, filtres, lu, préférences, journalisation)                                        | `notifications.test.js`, `unified-notification-service.test.js`, `shell-ui.test.js`                                                                                             |
| Tableaux de bord projet et portefeuille cohérents                                                                    | `dashboards.test.js`, `dashboards-ui.test.js`                                                                                                                                   |
| Aucune donnée dupliquée ni stockée                                                                                   | `tests/unit/integration/read-only.test.js`, `dashboards.test.js` (aucun fichier modifié), `links.test.js` (aucun libellé copié)                                                 |
| Suppressions logiques et liens orphelins                                                                             | `links.test.js` (supprimé, manquant, réparation), `dashboards.test.js` (module désactivé)                                                                                       |
| Accessibilité                                                                                                        | balayage `tests/integration/quality/accessibility.test.js` (routes `/recherche`, `/notifications`, `/methodes/*`…), E2E (clavier, `aria-expanded`, nom accessible de la cloche) |
| Performance de la recherche                                                                                          | `tests/integration/quality/search-performance.test.js` (20 000 objets : recherche et compteur de notifications)                                                                 |
| Interface fluide et responsive, mode sombre, contraste élevé                                                         | E2E transverse : 360 px sans débordement, `prefers-color-scheme: dark`, `prefers-contrast: more`                                                                                |

## Limites connues

- La recherche, les notifications et les tableaux de bord relisent les sources à chaque appel : le coût croît avec le volume (mesuré à 20 000 objets : recherche ≈ 0,4 s la première fois, compteur de notifications ≈ 0,15 s).
- Le lien risque ↔ décision n'est stocké nulle part : il apparaît seulement quand un document ou une communication référence les deux.
- « Liens et méthodes » est proposé dans le tableau de planning, pas dans les vues Gantt, Kanban et PERT.
- Les notifications sont calculées à l'ouverture (pas de tâche planifiée) : il n'y a pas de notification pour une personne qui n'ouvre pas l'application.
