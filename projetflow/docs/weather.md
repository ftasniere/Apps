# Météo projet et présentations PowerPoint

Évaluer l'état d'un projet par **dimension** (vert, orange, rouge), en déduire un **statut global**, conserver l'**historique**, puis générer une **présentation PowerPoint** prête pour un comité de pilotage. Tout se passe dans le navigateur : **aucune donnée n'est envoyée à un service tiers**. La météo est un enregistrement **séparé** du projet : elle ne modifie jamais `projects.json` ni aucune autre donnée. Règles métier **pures** dans `src/modules/weather/` et `src/modules/reports/pptx-deck.js`, services orchestrés (droit → validation → transaction → audit), dépôts dans `src/data/repositories/`, assemblage dans `src/composition/weather.js`, écrans dans `src/ui/pages/project-weather.js`, `weather-history.js`, `weather-presentation.js`, `presentation-templates.js`, `weather-settings.js`.

## Données

Trois fichiers neufs, **schéma v1** (aucune migration, aucun schéma existant modifié) :

| Fichier                        | Collections                   | Contenu                                                                                       |
| ------------------------------ | ----------------------------- | --------------------------------------------------------------------------------------------- |
| `project-weather.json`         | `weathers`, `weatherSettings` | Météos (période, statuts, justifications, indicateurs figés) et règles réglables              |
| `presentation-templates.json`  | `templates`                   | Modèles de présentation de l'organisation (le modèle standard est intégré au code)            |
| `presentation-generation.json` | `generations`                 | Journal des générations : qui, quand, modèle, sections, nom, taille, empreinte, chemin, échec |

Le journal ne contient **jamais** le fichier généré.

## Règles de calcul

- **Neuf dimensions** : planning, budget, périmètre, qualité, risques, ressources, parties prenantes, décisions, communication.
- **Statut proposé** par dimension, à partir des données réelles (`weather-kpis.js`, `weather-rules.js`) : retards de tâches et de jalons, écart d'avancement, dépassement de la fin prévue ; budget consommé et engagé ; risques critiques et actions de risque en retard ; décisions en attente (nombre et ancienneté) ; communications en retard et couverture ; parties prenantes clés réservées ou opposées ; personnes en surcharge. **Périmètre** et **qualité** n'ont aucune donnée de calcul : saisie manuelle.
- **Seuils** : valeurs par défaut en code, réglables par l'Administrateur (`/parametres/meteo`) avec contrôle de cohérence (un seuil rouge est plus sévère que l'orange).
- **Statut retenu** par dimension : le calcul par défaut, modifiable. **Tout statut non vert exige une justification**, et **tout écart avec le calcul aussi**.
- **Statut global** : un rouge ⇒ rouge ; un orange sans rouge ⇒ orange ; sinon vert. Réglable (rouge si au moins N oranges, etc.). Une **dérogation** manuelle exige une justification et est journalisée (`weather.override`).
- **Tendance** : comparaison avec la dernière météo **validée** du projet (globale et par dimension). Une baisse de gravité est une amélioration.
- **Cycle** : brouillon → validée. Une météo **validée est figée** (indicateurs compris) ; pour la période suivante, on crée une nouvelle météo qui référence la précédente. Une période n'a qu'une météo par projet.
- **Statuts affichés avec une forme et un libellé** : cercle (vert), triangle (orange), carré (rouge).

## Présentation PowerPoint

- **Bibliothèque** : PptxGenJS 4 (MIT), chargée **à la demande** et embarquée dans `projetflow.html` (≈ +460 Ko). En mode développement (`npm run dev`), elle n'est pas servie : la génération affiche un message clair ; utiliser le fichier construit. Dépendance transitive `image-size` forcée à une version corrigée (`overrides`), et **absente** du fichier construit (test `unit/quality/pptx-bundle`).
- **Aucun service tiers** : la CSP interdit toute connexion (`connect-src 'none'`) ; seules des images `data:` PNG ou JPEG sont embarquées (le SVG est refusé dans un modèle et ignoré pour le logo de l'organisation).
- **Chaîne** : `weather-service` → données → `buildDeck` (diapositives en représentation intermédiaire, en pouces, 16:9) → `pptx-service` (PptxGenJS) → octets. **La même représentation sert l'aperçu SVG** : l'aperçu montre ce qui sera généré (la mise en page finale dépend de PowerPoint).
- **Modèle standard** : 10 diapositives (garde, météo globale, dimensions, indicateurs, planning et jalons, risques, décisions, points d'attention et actions, prochaines étapes, annexes), non modifiable, duplicable.
- **Modèles de l'organisation** : thème (couleurs avec contraste vérifié, police, logo PNG/JPEG), pied de page, diapositives (type, titre, activée, masquer si vide, ordre) et **blocs** : champ dynamique (vocabulaire fermé `FIELDS` / `LIST_SOURCES`), texte libre (variables `{{project.name}}` fermées, jamais interprété), image (texte alternatif obligatoire), lien (http/https).
- **Sections vides** masquées si le modèle le demande ; la génération fonctionne sans aucune donnée optionnelle. Les tableaux longs sont tronqués avec « … et N autre(s) ».
- **Livraison** : téléchargement local (`downloadText` avec octets), et/ou enregistrement dans `presentations/<code projet>/` du dossier de données par `file-store.writeAttachment` (**jamais d'écrasement** : suffixe `-2`, `-3`…). Mode « les deux » : si l'enregistrement échoue, le téléchargement reste valable et l'échec est signalé.
- **Journal** : `weather.generate` et `weather.generate.failed` (audit partagé) et `presentation-generation.json`. Les notes de chaque diapositive contiennent son texte (accessibilité, recherche).

## Permissions

| Action                                                     | Utilisateur | Gestionnaire | Administrateur |
| ---------------------------------------------------------- | :---------: | :----------: | :------------: |
| Consulter la météo, l'historique, les modèles, le journal  |     ✅      |      ✅      |       ✅       |
| Créer, modifier, valider une météo ; générer un PowerPoint |      —      |      ✅      |       ✅       |
| Créer, modifier, dupliquer un modèle de présentation       |      —      |      ✅      |       ✅       |
| Supprimer un modèle ; régler les règles de la météo        |      —      |      —       |       ✅       |

Droits `weather.*` dans `src/security/permissions.js`, revérifiés par chaque service. Un projet réservé aux gestionnaires reste invisible (météo comprise).

## Écarts assumés

- Le cahier des charges dit « l'Administrateur crée, modifie, duplique et supprime les modèles » ; le tableau de permissions ouvre la création aux Gestionnaires : le **tableau** a été retenu.
- Une météo peut être validée par son auteur (rapport interne, rien n'est diffusé).
- Une présentation peut être générée à partir d'un **brouillon** (la version l'indique « (brouillon) »).
- `npm run dev` ne charge pas PptxGenJS (serveur statique limité à `src/` et `assets/`).
- Les graphiques natifs PowerPoint ne sont pas utilisés : l'évolution se lit dans l'application (SVG et tableau).

## Tests

`tests/unit/weather/` (règles, indicateurs, comparaison, modèle de présentation), `tests/integration/weather/` (services, génération relue en dézippant le .pptx, OneDrive, erreurs, 401/403/409, écrans), `tests/integration/quality/` (cohérence des schémas, accessibilité de 11 routes, performance), `tests/unit/quality/pptx-bundle.test.js`, `tests/e2e/weather-pptx.spec.js` (téléchargement réel sous CSP, enregistrement OPFS, 360 px).
