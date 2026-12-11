# Bancs d'essai

Scripts Node + Playwright (Chromium) qui pilotent `index.html` : `npm i playwright` puis `node tests/<script>.js`.
Ils ne font partie ni de l'application ni de sa livraison.

| Script | Rôle |
|---|---|
| `banc-ocr.js` | Fabrique des pages de scan dégradées (résolution, inclinaison, bruit, flou, contraste, JPEG) à partir d'une page dont les données personnelles et leur position sont connues, les passe dans la vraie chaîne OCR → détection → rectangles, et mesure la part des données réellement noircie. |
| `simulation-onedrive.js` | Simule un dossier OneDrive (OPFS) avec pannes injectées : fichier tronqué ou vide, verrouillé, copie de conflit, dossier pas encore synchronisé, écriture altérée, modification par un autre poste. |
| `caviardage-pdf.js` | Génère le PDF caviardé depuis un exemple (natif ou scanné), le télécharge et vérifie qu'il ne contient ni texte, ni police, ni lien. |
