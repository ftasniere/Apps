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

### Version 2.2.0 (11/12/2026) — journal d'audit

Environnement : Chrome for Testing 158 (headless, Linux), page servie en `http://127.0.0.1` avec un dossier OPFS à la place du sélecteur natif, **deux onglets** partageant le même dossier.

| Test | Résultat |
|---|---|
| Écritures simultanées de 2 sessions (25 événements chacune) | 50/50 conservés (2 fichiers) — avant : 1 événement perdu |
| Clé d'audit : présente chiffrée dans `users.json`, jamais en clair, effacée à la déconnexion | OK |
| Scellé puis rapport | chaînes cohérentes, 0 anomalie, 0 événement non scellé |
| Modification simple d'un événement | détectée |
| Chaîne **entièrement recalculée** (passait inaperçue avant) | détectée (contenu différent du scellé) |
| Suppression des 5 derniers événements (chaîne restée valide) | détectée |
| Suppression d'un événement au milieu | détectée |
| Suppression d'un fichier de session scellé | détectée |
| Faux scellé (HMAC invalide) | détecté |
| Faux fichier de session cohérent ajouté après le scellé | signalé « non scellé » |
| Changement de mot de passe administrateur, reconnexion | clé toujours déverrouillée, scellés valides |
| Base v2.0 (sans clé, ancien fichier mensuel) | clé créée, ancien fichier scellé |
| Clé supprimée alors que des scellés existent | aucune clé neuve, alerte affichée |

Non testé : deux **vrais postes** sur un vrai OneDrive (délais de synchronisation, copies en conflit) ; une vérification pendant une synchronisation incomplète peut signaler à tort des événements « supprimés » (le message invite à réessayer).

### Version 2.2.0 — noms sans civilité

| Test | Résultat |
|---|---|
| 10 phrases avec noms sans civilité (prénoms composés, particules, NOM Prénom, titres en majuscules, relations) | 10/10 détectées |
| 8 textes sans personne (formules de politesse, institutions, voies, noms communs homonymes de prénoms) | 7/8 sans faux positif ; le 8e contient « Charles de Gaulle » (personne réelle) |
| Propagation sensible à la casse (« Marie Petit » puis « le petit chat marie sa fille ») | seuls les noms propres sont masqués |
| Corpus de contrôle : 7 fichiers de documentation française (30 000 caractères) | 0 faux positif |
| Non-régression : PDF d'exemple (14 DCP), scans, lot, cas de la v2.0.1 | identiques |

Non testé : taux de détection et de faux positifs sur de vrais documents (courriers, comptes rendus, dossiers). Les phrases de test sont écrites pour cette recette ; mesurer sur un échantillon représentatif, notamment avec des noms d'origines variées absents du dictionnaire.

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

### Version 2.3.0 — PDF caviardé, OCR des scans, dossier OneDrive (11/12/2026, Chromium 158 headless, Linux)

**PDF caviardé** (`tests/caviardage-pdf.js`) : natif (`anonymiser.pdf`) 14 zones noircies, 0 non localisée ; scan (`anonymiser-scan.pdf`) 14 zones, contrôle OCR du résultat : 0 donnée lisible ; scan 4 pages (`scan-multipages.pdf`) 24 zones, 1,8 Mo. Le PDF produit relu par PDF.js : 0 caractère de texte ; recherche dans les octets : aucune police (`/Font`), aucun lien, aucune des données d'origine. Contrôle visuel des pages effectué (rectangles alignés, étiquettes lisibles).

**OCR sur scans dégradés** (`tests/banc-ocr.js`) : page de 17 lignes, 33 entités / 21 zones connues, dégradée (résolution, inclinaison, bruit, flou, contraste, JPEG) puis passée dans la vraie chaîne. « Couverture » = part de la surface réelle des données qui est noircie par les rectangles produits.

| Scan simulé | Sans redressement (v2.2) | v2.3 (redressement, mode auto) |
|---|---|---|
| 300 dpi, droit | 99,6 % — 33/33 entités | 99,6 % — 33/33 |
| 150 dpi, bruit léger | 99,6 % — 33/33 | 99,7 % — 33/33 |
| 200 dpi, +5°, bruit, contraste 0,6 | **54,3 %** — 7/33 | **99,1 %** — 33/33 |
| 200 dpi, −3°, bruit, contraste 0,7 | **60,8 %** — 15/33 | **99,0 %** — 33/33 |
| 100 dpi, +1°, bruit | 87,1 % — 28/33 | 97,8 % — 32/33 |
| 150 dpi, +2,5°, bruit fort, flou 0,8, contraste 0,8 | 0 % — 0/33 | 0 % — illisible (confiance 16 %, page signalée « peu fiable », 26–71 s) |

Constat important : sur une page inclinée, la **confiance Tesseract reste à 88–94 %** alors que la moitié des données n'est pas lue ; elle ne suffit donc pas comme indicateur, d'où le redressement systématique. Une page réellement illisible (dernière ligne) n'est pas rattrapable : l'application le signale mais l'utilisateur doit relire la page. Ces scans sont **synthétiques** : ils ne remplacent pas un essai sur vos documents.

**Dossier OneDrive simulé** (`tests/simulation-onedrive.js`, OPFS avec pannes injectées dans les vrais handles) : 20 vérifications OK — création refusée avec copie de conflit / fichier temporaire / dossier non vide / nom erroné / fichier arrivé pendant la saisie ; création nominale ; `users.json` tronqué deux fois ou vide 1,5 s → chargé après relecture ; toujours tronqué ou vide → erreur `DATA-SYNC` explicite ; fichier verrouillé deux fois → écrit, verrou permanent → `DATA-LOCKED`, écriture altérée → `DATA-WRITE_VERIFY` ; modification d'un autre poste → `WRITE-CONFLICT` ; copies de conflit et temporaires détectés, bannière affichée.

**Navigateur sans File System Access** (émulé en supprimant `showDirectoryPicker` dans Chromium ; **Firefox réel non testé**) : bannière explicative, aucune modale de dossier, analyse d'un scan redressé (-1,2°), caviardage PDF, diagnostic : OK, aucune erreur JavaScript.

**Régressions** : détection de noms 10/10 et 7/8 (faux positif connu « Charles de Gaulle »), corpus documentaire sans faux positif hors exemples volontaires, mêmes comptes d'entités qu'avant (14 / 14 / 14 / 21), traitement par lot OK, audit 22/22 (la création de base demande désormais de retaper le nom du dossier), build reproductible (`cmp`).

## Non testé à la livraison (à réaliser sur les postes cibles)

- **OCR sur de vrais scans de production** (photos, tampons, manuscrit, très basse résolution) : le banc d'essai utilise des dégradations simulées ; mesurer le taux de détection sur un échantillon représentatif.
- **Edge réel** : même moteur que Chromium, résultat attendu identique, à confirmer (Diagnostic → « Démarrage OCR »).
- **Postes avec Web Workers désactivés par stratégie** : l'OCR serait alors indisponible (message dédié) ; à vérifier si ce cas existe dans l'organisation.
- **Sélecteur de dossier natif** sur un vrai dossier OneDrive : Chrome et Edge Windows.
- **Edge** et **Firefox** (Firefox : modules uniquement, sans dossier partagé).

Pour chaque navigateur cible : Diagnostic → Lancer les tests → Exporter le rapport de compatibilité (JSON), puis joindre les fichiers à ce rapport.
