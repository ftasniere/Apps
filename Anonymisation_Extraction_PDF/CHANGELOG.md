# Journal des modifications

## 2.1.0

- **OCR sans lanceur, sans installation, sans serveur.** Tesseract.js 5.1.1 (cœur wasm SIMD/LSTM et modèle français) est désormais **embarqué dans `index.html`** et s'exécute dans un Worker `blob:` : un double-clic suffit, aucune option de navigateur. `Lancer_application.bat`, `lancer_application.sh` et `lib/tesseract/` sont supprimés. `index.html` pèse environ 7 Mo.
- **CSP durcie** : plus aucun script ni worker chargé depuis un fichier (`script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'`, `worker-src blob:`). Le réseau reste bloqué, y compris dans le worker OCR.
- Le traitement par lot lit désormais les PDF scannés (`exemples/lot/facture4-scan.pdf`).
- Diagnostic : contrôle de la présence de l'OCR et de WebAssembly SIMD ; messages d'erreur OCR revus.
- Ajout de deux scans d'exemple : `exemples/anonymiser-scan-degrade.pdf` et `exemples/scan-multipages.pdf`.
- Build : `build.py` intègre l'OCR et applique un correctif contrôlé au worker (voir `docs/documentation-technique.md`).

## 2.0.1

- **Détection des personnes** : la règle « civilité » (M., Mme, Dr…) ne franchit plus les retours à la ligne. `M. Martin⏎Adresse : …` n'est plus lu comme la personne « Martin Adresse ». Les mots de formulaire (Adresse, Patient, Tél., Courriel…) sont retirés en fin de nom et ne sont plus propagés dans le document.
- **Courriels** : les lettres accentuées (et autres lettres Unicode) sont acceptées dans la partie locale et le domaine. `prénom.nom@exemple.fr` est masqué en entier au lieu de laisser « pré » visible.
- **Accessibilité** : le focus clavier et la position de défilement de la page sont conservés quand l'interface est redessinée (cocher une donnée, changer un filtre ou un mode).
