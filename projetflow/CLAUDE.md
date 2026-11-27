# ProjetFlow

Application web locale (HTML5 + JS ES modules, sans serveur applicatif, sans framework) de gestion de projets et de portefeuille (PMBOK / PRINCE2). Données = fichiers JSON dans un dossier OneDrive, strictement séparés de l'application. Profils : Utilisateur (défaut), Gestionnaire, Administrateur.

## Commandes

- `npm run dev` : serveur statique de dev (http://localhost:5173) — outil de dev uniquement
- `npm test` : unitaires + intégration (`node:test` + jsdom) ; `test:unit`, `test:integration`
- `npm run test:e2e` : build puis Playwright sur `dist/projetflow.html` (`PLAYWRIGHT_CHROMIUM_PATH` pour un Chromium préinstallé)
- `npm run lint` / `npm run format` (`format:check` pour vérifier)
- `npm run build` : `dist/projetflow.html` mono-fichier, ouvrable en `file://` (les modules ES externes y sont bloqués par CORS)

## Architecture (couches, dépendances vers le bas uniquement)

`src/ui` (composants, layouts, icônes) → `src/modules` (vues/fonctionnalités) → `src/core` (router hash, store, notifications, erreurs) → `src/data` (schémas, migrations, repositories) → `src/onedrive` (accès Graph) ; `src/security` transverse. `src/app.js` assemble tout ; `src/main.js` est le point d'entrée.

- `ui`, `modules` et `core` n'importent jamais `onedrive/` ni `data/repositories/` (règle ESLint).
- Pictogrammes : SVG inline via `icon(name, { title? })` ; décoratif par défaut (`aria-hidden`), `title` ⇒ `role="img"`.
- Design system : jetons dans `assets/css/tokens.css` ; composants dans `components.css`.

## Conventions

- Code et identifiants en anglais ; interface et docs en français. ES modules, pas de dépendance runtime.
- Une fonction de création par composant (`button()`, `card()`…), DOM via `h()` ; jamais `innerHTML` avec du contenu non statique.
- Tests écrits avant l'implémentation. Commits conventionnels (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).

## Sécurité et données

- Aucun secret, jeton ou mot de passe en clair dans le code, les tests ou Git (`.env*` ignorés).
- Aucune donnée métier codée en dur.
- **Toute écriture OneDrive passe par `src/onedrive/file-store.js`** (ETag, détection de conflit : jamais d'écrasement silencieux ; file hors-ligne).
- Schémas JSON versionnés ; tout changement de schéma = migration dans `src/data/migrations/`.
- IndexedDB : configuration locale, session, brouillons, référence du répertoire OneDrive.

## État actuel

Squelette seulement : routeur, store, notifications, design system, icônes, modale Profil (sans authentification). Non implémenté : auth des profils, accès OneDrive/Graph, IndexedDB, schémas, `file-store.js`.

## Définition de terminé

Tests écrits et verts (`npm test`), `npm run lint` et `npm run build` sans erreur, aucune erreur console au chargement (e2e), aucun secret ajouté, docs et `CLAUDE.md` à jour, commit conventionnel.
