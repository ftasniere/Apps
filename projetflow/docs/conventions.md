# Conventions

- Composants : fonction pure retournant un élément DOM, options en objet. Accessibilité d'abord (libellés, ARIA, focus visible, pas de couleur seule).
- Thème : surcharger les variables de `assets/css/tokens.css` ; aucun style en dur dans les composants.
- Icônes : ajouter une entrée dans `src/ui/icons/icons.js` (grille 24, trait `currentColor`) et son test.
- Tests : `tests/unit` (logique, composants), `tests/integration` (assemblage jsdom), `tests/e2e` (Playwright sur le build).
- Commits conventionnels.
