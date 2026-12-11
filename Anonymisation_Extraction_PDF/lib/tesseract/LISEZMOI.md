# Ressources OCR (Tesseract.js) — à installer

L'OCR des pages scannées utilise **Tesseract.js 5.x**, exécuté localement en WebAssembly.
Ces fichiers ne sont pas inclus dans la livraison (ils n'étaient pas disponibles hors ligne lors de la génération) : copiez-les ici une fois, depuis un poste ayant accès à npm.

## Arborescence attendue

```
lib/tesseract/
├── tesseract.min.js              ← paquet npm tesseract.js@5        (dist/tesseract.min.js)
├── worker.min.js                 ← paquet npm tesseract.js@5        (dist/worker.min.js)
├── core/                         ← paquet npm tesseract.js-core@5   (tous les fichiers tesseract-core*.wasm.js)
│   ├── tesseract-core-lstm.wasm.js
│   ├── tesseract-core-simd-lstm.wasm.js
│   └── tesseract-core-relaxedsimd-lstm.wasm.js
├── lang/
│   └── fra.traineddata.gz        ← paquet npm @tesseract.js-data/fra (4.0.0_best_int/fra.traineddata.gz)
└── VERSION.txt                   ← noter les versions installées
```

## Récupération (poste connecté, une seule fois)

```
npm pack tesseract.js@5 tesseract.js-core@5 @tesseract.js-data/fra
```

Décompressez les trois archives `.tgz` puis copiez les fichiers indiqués ci-dessus. Aucune autre ressource n'est nécessaire : l'application ne télécharge rien.

## Lancement

En `file://`, Chrome et Edge bloquent les Web Workers chargés depuis un fichier et la lecture du fichier de langue (vérifié : `SecurityError`).
Ouvrez donc l'application avec **Lancer_application.bat** (Windows) ou **lancer_application.sh** (macOS/Linux) pour utiliser l'OCR.
Contrôle : onglet **Diagnostic → Lancer les tests → « Démarrage OCR »**.

Sans ces fichiers, tout le reste fonctionne (PDF natifs, anonymisation, modèles, lot) ; les pages scannées sont signalées « non lues ».
