# Anonymisation & Extraction PDF — v2.3.0

Application locale (`file://`), sans serveur, sans base de données, sans réseau.

- `index.html` : l'application (fichier unique : PDF.js et OCR Tesseract.js inclus, 7 Mo). Double-cliquer pour l'ouvrir dans Chrome ou Edge ; aucune installation, aucun lanceur, aucun serveur.
- `models/exemple-facture.json` : modèle d'extraction d'exemple.
- `exemples/` : PDF de démonstration (fictifs).
- `docs/` : guide utilisateur, documentation technique, limites de sécurité, rapport de tests, check-list de recette.
- `src/` : sources, bibliothèques versionnées (`src/vendor/`) et script d'assemblage `build.py`.
- `tests/` : bancs d'essai Node + Playwright (OCR sur scans dégradés, simulation de pannes OneDrive, caviardage PDF).
 