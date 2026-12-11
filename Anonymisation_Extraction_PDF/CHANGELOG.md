# Journal des modifications

## 2.3.0

- **PDF caviardé.** Nouveau format d'export « PDF caviardé (image, sans texte) » : chaque page est rendue en image, les données à anonymiser sont recouvertes de rectangles noirs (avec l'étiquette `[PERSONNE_1]` en blanc si elle tient), puis un NOUVEAU PDF est écrit à la main, sans couche de texte, sans police, sans lien, sans métadonnées ni pièces jointes d'origine : le texte masqué n'existe plus dans le fichier. Fonctionne sur les PDF natifs comme sur les scans (positions des mots OCR). Résolution 100/150/200 dpi, aperçu des pages avant téléchargement, avertissement si une occurrence n'a pas pu être localisée ou si une page est peu fiable, **contrôle optionnel par OCR du résultat** (relit le PDF produit et signale toute donnée encore lisible). Le téléchargement n'est possible que si le PDF correspond exactement à la sélection validée. Les pages scannées illisibles bloquent la génération (elles ne peuvent pas être caviardées).
- **OCR : redressement et nettoyage des scans.** Mesure de l'inclinaison (profil de projection, précision 0,1°) et redressement automatique avant OCR ; si la confiance reste faible (< 80 %), seconde passe avec étirement du contraste, débruitage et seuillage adaptatif (Bradley), la meilleure est conservée. Les boîtes de caviardage sont ramenées dans le repère du PDF d'origine. Le texte de page est désormais reconstruit à partir des mots reconnus (positions garanties). Le tableau des pages indique l'inclinaison corrigée, le nettoyage appliqué, et signale les pages à confiance < 70 % (« relire la page »). Résultats chiffrés : `docs/rapport-tests-compatibilite.md`.
- **Dossier OneDrive : garde-fous d'initialisation.** Un dossier sans `users.json` ne devient une nouvelle base que s'il est réellement vide : deux analyses à 2,5 s d'intervalle, refus s'il contient des copies de conflit OneDrive (`users-NOMDEPC.json`, `users (1).json`…) ou des fichiers temporaires de synchronisation, nom du dossier à retaper pour confirmer, dernier contrôle juste avant d'écrire. Le message d'erreur « données introuvables » explique désormais la cause probable (synchronisation incomplète, conflit) et déconseille de recréer.
- **Dossier OneDrive : lectures et écritures robustes.** Fichier vide, tronqué ou verrouillé (placeholder OneDrive, écriture d'un autre poste) : trois nouvelles tentatives avant une erreur explicite `DATA-SYNC` / `DATA-LOCKED` (au lieu de « fichier JSON illisible »). Chaque écriture est relue et comparée (`DATA-WRITE_VERIFY`).
- **Copies de conflit OneDrive** détectées à chaque chargement : bannière pour tous, détail pour l'administrateur, ligne dédiée dans le Diagnostic.
- **Diagnostic** : auto-tests du caviardage graphique (rendu → JPEG → PDF → relecture sans texte), du redressement et des fonctions JavaScript requises, dans le rapport de compatibilité exporté.
- Sources : `src/app2b_redact.js` (nouveau). Bancs d'essai reproductibles dans `tests/`.
- Reste non validé faute de poste/ressources dans l'environnement de développement : scans réels de production, Edge, Firefox, dossier OneDrive réel (voir `docs/rapport-tests-compatibilite.md`).
## 2.2.1

- **Dictionnaire de prénoms étendu à ≈ 1 230 entrées** (≈ 800 → 1 228) : ajout des prénoms les plus fréquents (fréquence relative ≥ 0,001) du jeu de données « Liste de prénoms et patronymes » de data.gouv.fr, lu comme simple fichier de données dans le paquet `@socialgouv/match-entities` 1.1.18 (licence Apache-2.0, DNUM des ministères sociaux) — aucun code du paquet n'est embarqué ni exécuté. Particules et mots non-prénoms écartés ; 53 prénoms qui sont aussi des noms communs, lieux ou noms de famille (Fleur, Blanche, Max, Nancy, Robin…) sont marqués ambigus (`~`) : détectés après une civilité ou un libellé, pas seuls. La licence du jeu de données d'origine n'a pas pu être vérifiée depuis l'environnement de développement : à confirmer avant diffusion hors de l'organisation.
- Tests : 10/10 cas positifs, aucun faux positif sur le corpus documentaire (hors exemples volontaires), 14 entités sur les PDF d'exemple.

## 2.2.0

- **Journal d'audit — plus d'événements perdus entre postes.** Un fichier par session (`audit/AAAA-MM/s-<session>.json`), écrit par cette seule session, au lieu d'un fichier mensuel réécrit par tous les postes. Les anciens fichiers mensuels (v2.0) restent lus et vérifiés.
- **Journal d'audit — intégrité réelle.** Les empreintes seules pouvaient être recalculées par quiconque écrivait dans le dossier. Des **scellés signés en HMAC-SHA256** (audit/seals/) figent désormais le contenu ; la clé d'audit est chiffrée par le mot de passe de chaque administrateur (AES-256-GCM) et n'existe en clair qu'en mémoire d'une session administrateur. L'écran Audit signale : événement modifié, supprimé ou tronqué (même chaîne recalculée), fichier supprimé, faux scellé, événements non encore scellés.
- La clé d'audit n'est jamais recréée si des scellés existent déjà (clé supprimée ou `users.json` restauré partiellement) : alerte, pour qu'on ne puisse pas effacer de preuves.
- **Noms sans civilité.** Nouvelle règle `PRENOM` (dictionnaire d'environ 800 prénoms, `src/vendor/prenoms.txt`) : « Julien Lefèvre », « DUPONT Jean », « Anne-Sophie de La Fontaine » sont détectés sans « M. » ni « Nom : ». Nouvelle règle `RELATION` : « je m'appelle… », « mon voisin… », « fille de… », « signé par… ». Les prénoms ambigus (Rose, Marine, Olive…) sont écartés de la détection automatique.
- **Propagation** : le prénom est désormais propagé comme le nom de famille, et la propagation est **sensible à la casse** (une personne nommée « Petit » ou « Marie » ne masque plus « petit » ni « marie » en minuscules dans le reste du texte).
- Documentation et rapport de tests mis à jour.
- Documentation (`limites-securite.md`) corrigée : le journal détecte toute modification par une personne **sans** la clé ; il ne protège pas contre un administrateur ni contre les événements postérieurs au dernier scellé.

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
