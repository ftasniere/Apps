# Rapport de tests de compatibilité `file://`

## Tests réalisés à la livraison v2.0 (10/12/2026)

Environnement : Chrome for Testing 158 (headless, Linux), page ouverte en `file://`, tests automatisés (Playwright).

| Test | Résultat |
|---|---|
| Ouverture hors connexion depuis `index.html` | OK |
| Requêtes réseau émises par la page pendant les traitements | **0** (CSP : la requête de test est bloquée avant envoi) |
| PDF.js embarqué (thread principal), extraction du texte natif | OK |
| Décodeurs wasm embarqués (JBIG2, JPEG 2000, ICC) | présents, chargés sans fetch |
| Module 1 — PDF natif : 14 DCP détectées (personnes, adresse, CP/ville, téléphone, courriel, NIR, IBAN, carte, date de naissance, immatriculation, IP), export `.md`, journal CSV | OK |
| Module 1 — PDF scanné sans Tesseract : page signalée « non lue » | OK (v2.0) |
| Module 1 — PDF scanné avec OCR **simulé** : 14 DCP détectées | OK (v2.0) |
| Modèle : zone dessinée à la souris, ancres, regex, test sur référence, export JSON, réimport | OK |
| Lot : dossier + sous-dossier, 3 natifs, 1 scanné (OCR simulé), 1 PDF corrompu (Erreur), 1 non-PDF ignoré ; CSV, rapport CSV/JSON | OK |
| Web Worker créé depuis un **fichier** `file://`, sans option de navigateur | **bloqué** (`origin 'null'`) — d'où l'abandon du lanceur |
| Web Worker `blob:` en `file://`, sans option de navigateur | OK |

### Version 2.1.0 (11/12/2026) — OCR Tesseract.js réel, sans lanceur

Environnement : Chrome for Testing 158 (headless, Linux), `file://`, **aucune option de navigateur**, dossier ne contenant que `index.html`, `exemples/`, `models/`.

| Test | Résultat |
|---|---|
| Démarrage OCR (Diagnostic) : moteur et langue française chargés | OK |
| `anonymiser-scan.pdf` (scan propre) | OCR, confiance 94 %, 14 DCP, 2,3 s |
| `anonymiser-scan-degrade.pdf` (bruit, rotation, flou, 110 dpi) | OCR, confiance 92 %, 14 DCP, 1,7 s |
| `scan-multipages.pdf` (4 pages) | OCR 83 à 91 %, 21 DCP, 2,7 s |
| Réutilisation du worker (2e analyse), OCR forcé sur PDF natif | OK |
| Plus long gel de l'interface pendant l'OCR | 26 à 220 ms |
| Lot `exemples/lot/` : le scanné `facture4-scan.pdf` est désormais lu | 4 OK, 1 Erreur (le PDF corrompu), `notes.txt` ignoré |
| Requêtes réseau sortantes (page et worker) | 0 |

Tests du socle de données (File System Access API simulée avec un dossier OPFS, servi en local pour le test, car OPFS est interdit en `file://`) :

| Test | Résultat |
|---|---|
| Modale de validation avant toute demande d'autorisation (poste neuf, autorisation à renouveler) | OK (`requestPermission` appelé uniquement après clic) |
| Dossier vide → création du premier administrateur, 4 fichiers JSON au format `{version, updatedAt, data}` | OK |
| Mots de passe hachés (aucun en clair), mauvais mot de passe refusé, mot de passe temporaire forcé | OK |
| Handle relu depuis IndexedDB au rechargement, retour au profil Utilisateur | OK |
| Gestionnaire : publication d'un modèle, droits du profil Utilisateur seulement, règles DCP | OK |
| Conflit : `models.json` modifié en externe → refus + proposition de recharger | OK |
| Audit : 16 événements, chaîne d'empreintes cohérente | OK |

## Non testé à la livraison (à réaliser sur les postes cibles)

- **OCR sur de vrais scans de production** (photos, scans inclinés, tampons, manuscrit, très basse résolution) : les exemples fournis sont synthétiques ; mesurer le taux de détection sur un échantillon représentatif.
- **Edge réel** : même moteur que Chromium, résultat attendu identique, à confirmer (Diagnostic → « Démarrage OCR »).
- **Postes avec Web Workers désactivés par stratégie** : l'OCR serait alors indisponible (message dédié) ; à vérifier si ce cas existe dans l'organisation.
- **Sélecteur de dossier natif** sur un vrai dossier OneDrive : Chrome et Edge Windows.
- **Edge** et **Firefox** (Firefox : modules uniquement, sans dossier partagé).

Pour chaque navigateur cible : Diagnostic → Lancer les tests → Exporter le rapport de compatibilité (JSON), puis joindre les fichiers à ce rapport.
