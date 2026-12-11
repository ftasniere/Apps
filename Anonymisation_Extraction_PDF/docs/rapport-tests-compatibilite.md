# Rapport de tests de compatibilité `file://`

## Tests réalisés à la livraison (10/12/2026)

Environnement : Chrome for Testing 158 (headless, Linux), page ouverte en `file://`, tests automatisés (Playwright).

| Test | Résultat |
|---|---|
| Ouverture hors connexion depuis `index.html` | OK |
| Requêtes réseau émises par la page pendant les traitements | **0** (CSP : la requête de test est bloquée avant envoi) |
| PDF.js embarqué (thread principal), extraction du texte natif | OK |
| Décodeurs wasm embarqués (JBIG2, JPEG 2000, ICC) | présents, chargés sans fetch |
| Module 1 — PDF natif : 14 DCP détectées (personnes, adresse, CP/ville, téléphone, courriel, NIR, IBAN, carte, date de naissance, immatriculation, IP), export `.md`, journal CSV | OK |
| Module 1 — PDF scanné sans Tesseract : page signalée « non lue » | OK |
| Module 1 — PDF scanné avec OCR **simulé** (même interface que Tesseract.js) : 14 DCP détectées | OK |
| Modèle : zone dessinée à la souris, ancres, regex, test sur référence, export JSON, réimport | OK |
| Lot : dossier + sous-dossier, 3 natifs, 1 scanné (OCR simulé), 1 PDF corrompu (Erreur), 1 non-PDF ignoré ; CSV, rapport CSV/JSON | OK |
| Web Worker depuis un fichier `file://` **sans** lanceur | **bloqué** (`SecurityError`) |
| Web Worker + lecture de fichier local **avec** `--allow-file-access-from-files` (lanceur) | OK |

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

- **Tesseract.js réel** (non disponible hors ligne lors de la génération) : installer `lib/tesseract/`, ouvrir avec le lanceur, Diagnostic → « Démarrage OCR », puis analyser `exemples/anonymiser-scan.pdf`.
- **Sélecteur de dossier natif** sur un vrai dossier OneDrive : Chrome et Edge Windows.
- **Edge** et **Firefox** (Firefox : modules uniquement, sans dossier partagé).

Pour chaque navigateur cible : Diagnostic → Lancer les tests → Exporter le rapport de compatibilité (JSON), puis joindre les fichiers à ce rapport.
