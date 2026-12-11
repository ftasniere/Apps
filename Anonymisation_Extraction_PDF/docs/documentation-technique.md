# Documentation technique — v2.1.0

## Architecture

| Élément | Rôle |
|---|---|
| `index.html` | Application complète en **un seul fichier** : interface, logique (JavaScript vanilla, sans framework ni module ES), **PDF.js 6.2.108 embarqué** (bundle IIFE) et ses décodeurs WebAssembly (JBIG2, JPEG 2000, ICC) en base64, **OCR Tesseract.js 5.1.1 embarqué** (cœur wasm SIMD/LSTM + modèle français `best_int`). Aucun fichier annexe |
| `models/` | Modèles d'extraction d'exemple (JSON) |
| `src/` | Sources et script d'assemblage `build.py` (`python3 build.py ../index.html`) ; `src/vendor/` contient les bibliothèques versionnées (PDF.js, `vendor/tesseract/` avec licences et `VERSIONS.json`) |

### Contournement des restrictions `file://` (sans lanceur, sans option de navigateur)
- Pas de module ES ni de `fetch()` : tout est inline.
- **PDF.js** s'exécute dans le thread principal (`window.pdfjsWorker` présent → « fake worker ») : aucun Web Worker requis.
- Les fichiers wasm de PDF.js sont fournis par une `BinaryDataFactory` personnalisée (`EmbeddedDataFactory`) : aucune lecture de fichier.
- **OCR (Tesseract.js)** : en `file://`, Chrome et Edge refusent un Worker créé depuis un fichier et la lecture du modèle de langue. Le contournement :
  1. le cœur wasm (`tesseract-core-simd-lstm.wasm.js`) et le worker (`worker.min.js`) sont **fusionnés dans un seul script** et exécutés par un **Worker `blob:`** (un worker `blob:` ne peut pas `importScripts` un autre `blob:`) ;
  2. le modèle français est transmis **en octets** (`createWorker([{code:'fra',data}])`) : ni `fetch`, ni lecture de fichier ;
  3. ces ressources sont dans des blocs `<script type="text/plain">` (non exécutés) lus par l'application ;
  4. `build.py` applique un correctif d'une occurrence au worker (bug amont 5.1.1 : `initialize` lisait `l.data` au lieu de `l.code`) et échoue si le motif change.
  Prérequis navigateur : WebAssembly SIMD (Chrome / Edge ≥ 91). Un navigateur sans SIMD ou sans Web Workers signale « OCR impossible » ; le reste fonctionne.
- **CSP** : `connect-src 'none'`, `script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'`, `worker-src blob:` (aucun script ni worker chargé depuis un fichier). Le Worker OCR hérite de la CSP : aucune requête réseau possible, y compris depuis le worker (vérifié).

## Données partagées (dossier OneDrive)

Chaque fichier : `{ "version": 1, "updatedAt": "ISO-8601", "data": [ ... ] }`.

| Fichier | Contenu de `data` |
|---|---|
| `users.json` | comptes : `id, login, displayName, profiles[MANAGER/ADMIN], active, mustChange, salt, hash, iterations, algo, createdAt`. Mot de passe = PBKDF2-SHA256 (600 000 itérations, sel aléatoire 16 octets par compte) |
| `rights.json` | `[{ profile: USER/MANAGER/ADMIN, perms: [...] }]` |
| `models.json` | modèles d'extraction (format ci-dessous) |
| `dcp-rules.json` | `{id, enabled}` pour les règles intégrées + règles personnalisées `{id, kind: regex/dict, type, label, pattern, flags, terms[], enabled}` |
| `audit/audit-AAAA-MM.json` | `data` = événements, `lastHash` = dernière empreinte de la chaîne |
| `backups/AAAAMMJJ-HHMM/` | copies des quatre fichiers |

**Écriture** : contrôle de `lastModified` (valeur lue au chargement ≠ valeur actuelle → conflit, proposition de recharger), puis `createWritable → write → close` en une opération.

**Handle du dossier** : IndexedDB, base `anon_extract`, object store unique `settings`, clé `dataDirHandle`. Au démarrage : `queryPermission`, puis modale de validation, puis `requestPermission` sur clic (geste utilisateur).

## Droits (catalogue)

`process.run`, `models.read`, `models.write`, `rules.write`, `rights.user`, `rights.manage`, `accounts.manage`, `audit.read`, `folder.manage`.
Verrouillés pour ADMIN : `rights.manage`, `accounts.manage`, `folder.manage`. Toute action sur les données partagées exige des données connectées et le droit correspondant (`canData`).

## Format d'un modèle d'extraction (export)

```json
{ "type": "modele-extraction", "version": 1, "data": {
  "id": "uuid", "name": "…", "description": "…", "revision": 1,
  "reference": { "fileName": "…", "pages": 1, "width": 595, "height": 842 },
  "fields": [ { "id": "uuid", "name": "numero_facture", "label": "N° de facture",
    "type": "text|number|amount|date", "method": "zone|anchor|regex",
    "page": 1, "zone": { "x": 120, "y": 77, "w": 140, "h": 19 },
    "anchor": "", "regex": "", "required": true } ] } }
```
Zones en points PDF (1/72 pouce), origine en haut à gauche, rotation de page appliquée. `page: 0` signifie « toutes les pages » (ancre, regex).
Normalisation : montants `1234,56`, nombres au format français, dates `JJ/MM/AAAA`.

## Détection des DCP (règles intégrées)

Courriels ; téléphones FR ; NIR (clé contrôlée) ; IBAN (modulo 97) ; cartes bancaires (Luhn) ; dates de naissance (après « né(e) le », « date de naissance ») ; personnes après une civilité ou un libellé (Nom :, Patient :…) avec propagation du nom de famille ; adresses (numéro + voie) ; code postal + ville ; immatriculations ; adresses IP. Désactivées par défaut : toutes les dates, SIREN/SIRET. Ajouts possibles : expressions régulières et dictionnaires.

## Mise à jour d'une bibliothèque
**OCR** : remplacer les fichiers de `src/vendor/tesseract/` (paquets npm `tesseract.js`, `tesseract.js-core` — variante `simd-lstm` — et `@tesseract.js-data/fra`), mettre à jour `VERSIONS.json`, relancer `build.py` ; vérifier que le correctif du worker s'applique encore.

Remplacer les fichiers de `src/vendor/` (PDF.js : regénérer les bundles IIFE avec esbuild, `--format=iife --global-name=pdfjsLib` / `pdfjsWorker`), mettre à jour `pdfjs-version.json`, puis relancer `build.py`.
