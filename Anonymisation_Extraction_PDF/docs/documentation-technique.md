# Documentation technique — v2.0.1

## Architecture

| Élément | Rôle |
|---|---|
| `index.html` | Application complète en **un seul fichier** : interface, logique (JavaScript vanilla, sans framework ni module ES), **PDF.js 6.2.108 embarqué** (bundle IIFE) et ses décodeurs WebAssembly (JBIG2, JPEG 2000, ICC) en base64 |
| `lib/tesseract/` | OCR Tesseract.js 5.x et langue française (chargement optionnel par `<script>` classique) |
| `models/` | Modèles d'extraction d'exemple (JSON) |
| `src/` | Sources et script d'assemblage `build.py` (`python3 build.py ../index.html`) ; `src/vendor/` contient les bibliothèques versionnées |
| `Lancer_application.bat` / `.sh` | Lanceur local : profil navigateur dédié + `--allow-file-access-from-files` (OCR) |

### Contournement des restrictions `file://`
- Pas de module ES ni de `fetch()` : tout est inline ou chargé par `<script src>` classique.
- **PDF.js** s'exécute dans le thread principal (`window.pdfjsWorker` présent → « fake worker ») : aucun Web Worker requis.
- Les fichiers wasm de PDF.js sont fournis par une `BinaryDataFactory` personnalisée (`EmbeddedDataFactory`) : aucune lecture de fichier.
- **Tesseract.js** a besoin d'un Web Worker et de lire `fra.traineddata.gz`, ce que Chrome/Edge bloquent en `file://`. Vérifié en test : `SecurityError` sans lanceur, fonctionnement avec. D'où le lanceur.
- **CSP** : `connect-src 'none'`. Aucune requête réseau n'est possible depuis la page (vérifiable dans Diagnostic).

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
Remplacer les fichiers de `src/vendor/` (PDF.js : regénérer les bundles IIFE avec esbuild, `--format=iife --global-name=pdfjsLib` / `pdfjsWorker`), mettre à jour `pdfjs-version.json`, puis relancer `build.py`.
