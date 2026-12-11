# Documentation technique — v2.3.0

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

## Caviardage graphique et OCR des scans

- **Mise en page** : `PDF.pageText` et `OCR.recognize` renvoient `lay`, la liste des fragments `{str,x,y,w,h,bl,ff,o,rot,ocr}` (points PDF, origine en haut à gauche) où `o` est le décalage du fragment dans le texte de la page. Le texte de page est reconstruit à partir de ces fragments, y compris pour l'OCR (les positions sont garanties). Un texte non horizontal est conservé en boîte englobante (`rot`).
- **`REDACT`** (`src/app2b_redact.js`) : `pageBoxes` convertit chaque occurrence (`spansFor`, entités cochées) en rectangles : fragment entier, ou sous-chaîne positionnée par la largeur réelle des caractères mesurée au canevas avec la police de la page, avec une marge (on préfère couvrir trop que laisser dépasser une lettre) ; un rectangle par ligne ; marge élargie pour les mots OCR. `paint` dessine les rectangles et l'étiquette en blanc si elle tient. `writePdf` écrit un PDF 1.4 minimal (une image JPEG `DCTDecode` par page, aucun texte, aucune police, métadonnées neutres). `build` rend chaque page via PDF.js, vérifie pages non lues, occurrences non localisées, pages peu fiables et, en option, relit le résultat par OCR.
- **`IMG`** (`src/app2_engines.js`) : niveaux de gris, étirement du contraste (percentiles 1/99 %), flou 3×3, seuillage adaptatif de Bradley (image intégrale), mesure de l'inclinaison (profil de projection, ±10°, pas 0,5° puis 0,1°). `OCR.recognize(canvas,scale,log,mode)` : `raw` | `deskew` | `clean`. `CFG.ocrMode='auto'` : `deskew`, puis `clean` si la confiance < `CFG.ocrRetryConf` (80 %), meilleure confiance conservée. Les mots (`items`) restent dans le repère redressé (utile aux zones des modèles), `lay` est ramené dans le repère du PDF.
- **Limite connue** : la confiance Tesseract n'est pas un indicateur fiable d'une page inclinée (88–94 % alors que la moitié des données n'étaient pas lues) : d'où le redressement systématique.

## Données partagées (dossier OneDrive)

Chaque fichier : `{ "version": 1, "updatedAt": "ISO-8601", "data": [ ... ] }`.

| Fichier | Contenu de `data` |
|---|---|
| `users.json` | comptes : `id, login, displayName, profiles[MANAGER/ADMIN], active, mustChange, salt, hash, iterations, algo, createdAt` et, pour les administrateurs, `auditKey` (clé d'audit chiffrée, voir ci-dessous). Mot de passe = PBKDF2-SHA256 (600 000 itérations, sel aléatoire 16 octets par compte) |
| `rights.json` | `[{ profile: USER/MANAGER/ADMIN, perms: [...] }]` |
| `models.json` | modèles d'extraction (format ci-dessous) |
| `dcp-rules.json` | `{id, enabled}` pour les règles intégrées + règles personnalisées `{id, kind: regex/dict, type, label, pattern, flags, terms[], enabled}` |
| `audit/AAAA-MM/s-<session>.json` | **un fichier par session**, écrit par cette seule session (aucun écrasement entre postes). `data` = événements `{eventId, timestampUtc, sessionId, seq, accountId, profile, action, resource, result, prevHash, hash}` ; `hash = SHA-256(prevHash + JSON(événement))` |
| `audit/seals/seal-*.json` | **scellés** : `{createdAt, by, entries:[{path, count, lastHash}], hmac}`, `hmac` = HMAC-SHA256 de `{createdAt, by, entries}` avec la clé d'audit |
| `audit/audit-AAAA-MM.json` | ancien format mensuel (v2.0), toujours lu, vérifié et scellé |
| `backups/AAAAMMJJ-HHMM/` | copies des quatre fichiers |

**Robustesse OneDrive** : `readDoc(path,root,{retry:true})` relit jusqu'à 3 fois (400 / 1 200 / 2 500 ms) un fichier vide, tronqué ou verrouillé (`NotReadableError`, `InvalidStateError`…) avant `DATA-SYNC` / `DATA-LOCKED`. `writeRaw` retente 3 fois sur `NoModificationAllowedError` puis relit et compare (`DATA-WRITE_VERIFY`). `scanRoot()` classe les entrées de la racine : fichiers de base, **copies de conflit** (`/^(users|rights|models|dcp-rules)([-_ ].+| \(\d+\))\.json$/`), temporaires (`.tmp`, `.crswap`, `~$…`), autres. La création d'une base exige un dossier vide à deux analyses successives (2,5 s), sans conflit ni temporaire, le nom du dossier retapé et un dernier contrôle avant d'écrire.

**Écriture** : contrôle de `lastModified` (valeur lue au chargement ≠ valeur actuelle → conflit, proposition de recharger), puis `createWritable → write → close` en une opération.

**Handle du dossier** : IndexedDB, base `anon_extract`, object store unique `settings`, clé `dataDirHandle`. Au démarrage : `queryPermission`, puis modale de validation, puis `requestPermission` sur clic (geste utilisateur).

## Journal d'audit : concurrence et intégrité

- **Concurrence** : chaque session écrit son propre fichier (relecture avant écriture pour détecter une modification externe → événement `AUDIT_FILE_ALTERED`). Aucun fichier n'est écrit par deux postes.
- **Chaîne** : par fichier, `prevHash` + numéro d'ordre `seq` : détecte une modification, une insertion ou une suppression au milieu.
- **Clé d'audit** : 32 octets aléatoires, créés avec le premier administrateur (ou à la première connexion administrateur d'une base v2.0). Jamais stockée en clair : chaque administrateur en détient une copie chiffrée AES-256-GCM, avec une clé dérivée de **son** mot de passe (PBKDF2-SHA256, 600 000 itérations, sel distinct de celui de la connexion), dans `users.json` (`auditKey`). Elle n'existe en clair qu'en mémoire pendant une session administrateur et est effacée à la déconnexion.
  - Changement de son mot de passe, ou réinitialisation par un autre administrateur, création d'un administrateur : la clé est rechiffrée avec le nouveau mot de passe.
  - Un compte promu administrateur n'a pas la clé tant que son mot de passe n'est pas réinitialisé par un administrateur qui la détient.
  - Si des scellés existent mais qu'aucune clé n'est disponible (clé supprimée, `users.json` restauré partiellement), **aucune clé neuve n'est créée** (elle rendrait les anciens scellés invérifiables et permettrait d'effacer des preuves) : alerte et restauration de `users.json` depuis une sauvegarde.
- **Scellés** : créés à chaque connexion et déconnexion d'un administrateur, ou à la demande (écran Audit). Un scellé fige, pour chaque fichier, le nombre d'événements et la dernière empreinte, signés en HMAC. Un fichier dont la chaîne est rompue ou qui contredit un scellé précédent n'est jamais scellé : il est signalé. Seuls les fichiers du mois courant, du mois précédent et les fichiers inconnus sont relus au scellement.
- **Vérification** (écran Audit, administrateur) : chaînes, signature des scellés, fichiers scellés supprimés, événements supprimés ou modifiés depuis un scellé, événements non encore scellés.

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

Courriels ; téléphones FR ; NIR (clé contrôlée) ; IBAN (modulo 97) ; cartes bancaires (Luhn) ; dates de naissance (après « né(e) le », « date de naissance ») ; personnes : après une civilité ou un libellé (Nom :, Patient :…), **sans civilité** par le dictionnaire de prénoms (« Julien Lefèvre », « DUPONT Jean », « Anne-Sophie de La Fontaine »), ou introduites par une relation (« je m'appelle… », « mon voisin… », « fille de… ») ; propagation du nom de famille **et du prénom** dans le reste du document (propagation sensible à la casse : « Petit » ou « marie » en minuscules ne sont pas masqués) ; adresses (numéro + voie) ; code postal + ville ; immatriculations ; adresses IP. Désactivées par défaut : toutes les dates, SIREN/SIRET. Ajouts possibles : expressions régulières et dictionnaires.

### Détection des personnes sans civilité

- **Dictionnaire** `src/vendor/prenoms.txt` (≈ 1 230 prénoms (≈ 800 sélectionnés à la main + les prénoms les plus fréquents du jeu « Liste de prénoms et patronymes » de data.gouv.fr, via @socialgouv/match-entities, Apache-2.0) : français, maghrébins, d'Afrique de l'Ouest, d'Europe du Sud et de l'Est, anglo-saxons), embarqué dans `index.html` (bloc `dict-prenoms`). Format : un ou plusieurs prénoms par ligne ; `~prénom` = **ambigu** (aussi un nom commun ou un lieu : Rose, Marine, Olive, Maxime…), jamais détecté seul par cette règle ni propagé ; il reste détecté après une civilité ou un libellé. Prénoms composés reconnus dès que chaque partie figure dans la liste. Comparaison insensible à la casse et aux accents.
- **Règle `PRENOM`** (« Prénom + nom sans civilité ») : sur une même ligne, un prénom capitalisé suivi d'un nom (un seul nom de famille, particules `de`, `du`, `van`, `de la`… admises), ou un NOM en majuscules suivi d'un prénom. Les mots courants capitalisés (début de phrase, jours, mois, voies, services…) et les mots de formulaire ne sont jamais pris pour un nom. Dans un titre entièrement en majuscules, le prénom n'est suivi que d'un mot.
- **Règle `RELATION`** : nom introduit par « je m'appelle », « mon nom est », « mon/ma/son/sa… + voisin, collègue, fille, médecin… », « fils/fille/épouse/époux de », « signé/représenté par » (pour les prénoms absents du dictionnaire).
- **Limites** : un prénom absent du dictionnaire sans autre indice, un nom écrit en minuscules, une personne désignée par son seul nom de famille sans contexte, restent non détectés. Faux positifs possibles (personnalités, rues, marques portant un prénom : « Charles de Gaulle », « Pierre Fabre ») : la validation manuelle les écarte. Les deux règles se désactivent et se complètent dans « Règles DCP » ; le dictionnaire s'étend par une règle personnalisée de type dictionnaire.

## Mise à jour d'une bibliothèque
**OCR** : remplacer les fichiers de `src/vendor/tesseract/` (paquets npm `tesseract.js`, `tesseract.js-core` — variante `simd-lstm` — et `@tesseract.js-data/fra`), mettre à jour `VERSIONS.json`, relancer `build.py` ; vérifier que le correctif du worker s'applique encore.

Remplacer les fichiers de `src/vendor/` (PDF.js : regénérer les bundles IIFE avec esbuild, `--format=iife --global-name=pdfjsLib` / `pdfjsWorker`), mettre à jour `pdfjs-version.json`, puis relancer `build.py`.
