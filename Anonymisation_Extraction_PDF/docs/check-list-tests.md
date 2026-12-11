# Check-list de recette (un test par exigence)

| Exig. | Test manuel | Attendu |
|---|---|---|
| R1 | Couper le réseau, double-cliquer sur `index.html` (Chrome/Edge), Diagnostic → Lancer les tests | Page fonctionnelle, « Blocage réseau : requête bloquée », PDF.js embarqué OK |
| R2 | Ouvrir `index.html` dans un éditeur : chercher un nom, un compte ou un modèle | Aucune donnée métier ; tout est dans les fichiers JSON du dossier |
| R3 | Sélectionner un dossier OneDrive vide (admin), créer un modèle, vérifier le dossier dans l'Explorateur | `users.json`, `rights.json`, `models.json`, `dcp-rules.json` au format `{version, updatedAt, data}` |
| R4 | Ouvrir le bouton Profil | Trois profils ; Utilisateur actif par défaut et après rechargement |
| R5 | Changer de profil via le bouton Profil, puis « Déconnexion » | Changement effectif, retour à Utilisateur |
| R6 | Choisir Gestionnaire avec un mauvais mot de passe, puis le bon ; ouvrir `users.json` | Refus, puis accès ; champs `salt` et `hash` uniquement, aucun mot de passe en clair |
| R7 | Ouvrir l'application sur un poste neuf, puis après fermeture complète du navigateur | Fenêtre de l'application AVANT la fenêtre d'autorisation du navigateur |
| R8 | Administrateur → Données → Changer de dossier ; outils de développement → Application → IndexedDB | Base `anon_extract`, store `settings`, clé `dataDirHandle` |
| R9 | Inspecter les icônes (outils de développement) | Uniquement `<svg><use href="#i-…">` ; aucune image ni police d'icônes |
| M1 | Anonymiser `exemples/anonymiser.pdf`, puis `anonymiser-scan.pdf` (OCR intégré, sans lanceur ; essayer aussi `anonymiser-scan-degrade.pdf` et `scan-multipages.pdf`) | DCP détectées, validation manuelle, `.md`/`.txt` sans donnée d'origine, journal séparé |
| M2a | Créer un modèle sur `exemples/reference.pdf`, exporter en JSON, le supprimer, le réimporter | Modèle identique, test sur référence correct |
| M2b | Lot sur `exemples/lot/` avec `models/exemple-facture.json` | 3 natifs OK, 1 scanné (OK avec OCR, Erreur sans), 1 corrompu en Erreur, `notes.txt` ignoré ; CSV + rapport |
| Conflit | Deux postes ouverts : modifier un modèle sur A, puis enregistrer une modification sur B sans recharger | B : alerte de conflit et proposition de recharger |
| Mémoire | Analyser un document, fermer l'onglet, rouvrir | Aucune trace du document ni de l'analyse |
| Audit — concurrence | Deux postes (ou deux onglets) : générer des actions en même temps | Aucun événement perdu ; un fichier `audit/AAAA-MM/s-<session>.json` par session |
| Audit — scellés | Administrateur : se connecter, ouvrir Audit | « vérification de la signature : OK » ; scellé créé dans `audit/seals/` |
| Audit — falsification | Modifier un événement, supprimer des événements ou un fichier d'audit directement dans le dossier | Écran Audit : anomalie signalée (même si la chaîne a été recalculée) |
| Audit — clé | Changer le mot de passe administrateur, se reconnecter | Scellés toujours vérifiables |
| PDF caviardé | Format « PDF caviardé » → Générer → contrôler les vignettes → Télécharger ; ouvrir le PDF et tenter de sélectionner du texte | Aucun texte sélectionnable ; aucune donnée cochée n'est lisible |
| PDF caviardé — scan réel | Même test sur un scan de votre organisation (page inclinée, tampon) | Aucune lettre ne dépasse des rectangles ; sinon relire et ajouter à la main |
| OCR — page peu fiable | Analyser un scan très dégradé | Page à confiance < 70 % signalée « relire la page » ; téléchargement du PDF demande confirmation |
| OneDrive — conflit | Créer `users-NOMDEPC.json` dans le dossier de données, recharger | Bannière « copies de conflit » pour l'administrateur ; ligne rouge dans Diagnostic |
| OneDrive — initialisation | Sélectionner un dossier non encore synchronisé / avec fichier temporaire | Refus explicite ; sinon retaper le nom du dossier pour créer |
