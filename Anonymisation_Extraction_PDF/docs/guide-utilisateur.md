# Guide d'installation et d'utilisation — Anonymisation & Extraction PDF v2.3.0

## 1. Installation (aucun serveur, aucune base de données)

1. Copier le dossier de l'application sur le poste (ou sur un partage en lecture seule).
2. Ouvrir l'application : **double-cliquer sur `index.html`** (Chrome ou Edge). Rien d'autre à installer ni à lancer : l'OCR des PDF scannés est inclus dans le fichier et fonctionne hors connexion, sans option de navigateur.
3. Navigateurs : Chrome et Edge récents (toutes fonctions). Firefox : modules de traitement uniquement, car la File System Access API n'y existe pas (pas de dossier de données partagé).

## 2. Premier démarrage : dossier de données OneDrive

> **Avant de créer les données :** si elles existent déjà (autre poste, OneDrive en ligne), n'en créez PAS de nouvelles : attendez que OneDrive ait fini de synchroniser (icône verte) et sélectionnez le dossier existant. L'application refuse de créer une base dans un dossier qui contient des copies de conflit ou des fichiers temporaires de synchronisation, et demande de retaper le nom du dossier. Si une bannière signale des **copies de conflit** (`users-NOMDEPC.json`, `models (1).json`…), deux postes ont modifié le même fichier en même temps : comparez les versions dans l'Explorateur, gardez la bonne et supprimez la copie.

Les données partagées (comptes, droits, modèles, règles) sont des fichiers JSON dans un **dossier OneDrive synchronisé**.

- **Premier poste (administrateur)** : la fenêtre « Associer ce poste aux données » s'ouvre. Cliquer sur « Sélectionner le dossier de données », choisir un **dossier OneDrive vide**, puis créer le premier compte administrateur. Les fichiers `users.json`, `rights.json`, `models.json` et `dcp-rules.json` y sont créés.
- **Autres postes** : au premier lancement, la même fenêtre s'ouvre. Sélectionner le **même dossier OneDrive** (il contient déjà `users.json`). Ce choix est mémorisé dans le navigateur (IndexedDB).
- **Lancements suivants** : si le navigateur demande de renouveler l'autorisation, une fenêtre de validation s'affiche d'abord, puis la demande du navigateur.
- « Continuer sans les données » : les modules restent utilisables ; le message « Données non configurées, contactez l'administrateur » s'affiche.

## 3. Profils

Bouton **Profil** en haut à droite.

| Profil | Accès | Possibilités |
|---|---|---|
| Utilisateur | libre (par défaut) | anonymiser, traiter des lots, consulter les modèles et règles partagés (lecture seule) |
| Gestionnaire | identifiant + mot de passe | + créer/modifier/supprimer les modèles partagés, modifier les règles DCP, ajuster les droits du profil Utilisateur |
| Administrateur | identifiant + mot de passe | comptes, tous les droits, journal d'audit, dossier de données, sauvegardes |

Le profil actif n'est conservé qu'en mémoire : un rechargement ramène au profil Utilisateur. Une session est fermée après 15 minutes d'inactivité.

## 4. Module 1 — Anonymiser un PDF

1. **Anonymisation** → choisir un PDF (scanné ou natif) ou un `.txt` → **Analyser**. Les pages avec du texte sont lues directement ; les pages sans texte passent par l'OCR.
2. **Vérifier** la liste des données détectées : décocher les faux positifs, corriger le type, ajouter les oublis (« Ajouter une donnée » ou sélectionner un passage dans l'aperçu puis « Ajouter la sélection »). Cliquer sur un passage surligné l'ajoute ou le retire.
3. Choisir le remplacement (étiquettes `[PERSONNE_1]`, type `[PERSONNE]` ou masquage `█████`) et le format (`.md` ou `.txt`).
4. Cocher « J'ai vérifié les données détectées », puis **Télécharger le document anonymisé**. Un contrôle final signale les détections résiduelles.
   **Format « PDF caviardé »** : produit un PDF dont les données sont recouvertes de rectangles noirs. Choisir la résolution (100/150/200 dpi), cocher si possible « Contrôle par OCR du résultat », puis **Générer le PDF caviardé**. Contrôler ensuite les vignettes (aucune lettre ne doit dépasser des rectangles), lire les « points d'attention » éventuels, puis **Télécharger**. Le PDF produit ne contient que des images : le texte masqué est réellement détruit, mais le document n'est plus sélectionnable ni lisible par un lecteur d'écran.
   **Pages scannées** : le tableau d'analyse indique la confiance de l'OCR et le redressement appliqué. Une page à moins de 70 % est signalée : relire alors la page et ajouter à la main ce qui manque. L'application ne détecte que ce que l'OCR lit ; une donnée non lue n'est pas caviardée.
5. Facultatif : **Journal des remplacements** (CSV/JSON). Il contient les données d'origine : à stocker séparément et protégé.
6. **Effacer tout** vide la mémoire. Rien n'est conservé à la fermeture de l'onglet.

## 5. Module 2 — Modèles d'extraction

1. **Modèles → Nouveau modèle**, saisir le nom, charger un **PDF natif de référence**.
2. **Glisser sur la page** pour délimiter une zone : la fenêtre du champ s'ouvre avec le texte trouvé. Renseigner le nom technique (colonne du CSV), le type (texte, nombre, montant, date) et le caractère obligatoire.
3. Autres méthodes (« Ajouter un champ ») : **Après un libellé** (ex. `Date` → la valeur qui suit sur la ligne) ; **Expression régulière** (groupe 1 retenu). Une expression régulière peut aussi affiner une zone.
4. **Tester sur la référence**, puis :
   - **Enregistrer dans les données partagées** (gestionnaire) ;
   - **Garder pour cette session** ;
   - **Exporter en JSON**. Un modèle JSON se réimporte avec « Importer un modèle (JSON) ».

Un exemple est fourni : `models/exemple-facture.json` (référence : `exemples/reference.pdf`).

## 6. Module 2 — Traitement par lot

1. **Traitement par lot** → choisir le modèle → **Choisir un dossier** (sous-dossiers inclus) ou **Choisir des PDF**.
2. **Lancer le traitement**. Chaque PDF est détecté comme natif, scanné ou mixte ; l'OCR ne s'applique qu'aux pages sans texte et utiles au modèle.
3. Exports : **Résultats CSV / JSON**, **Rapport de traitement CSV / JSON** (totaux, statut par fichier, durée). Statuts : OK, À vérifier (champ manquant ou illisible), Erreur (PDF illisible, page scannée non lue).

Jeu d'essai : `exemples/lot/` (natifs, un scanné, un sous-dossier, un PDF corrompu, un fichier non PDF).

## 7. Administration

- **Comptes** : créer (mot de passe temporaire à changer à la première connexion), modifier les profils, désactiver, réinitialiser. Il reste toujours au moins un administrateur actif.
- **Droits** : matrice droits × profils (`rights.json`). Les droits d'administration de l'Administrateur sont verrouillés.
- **Données** : état des fichiers, sauvegarde datée dans `backups/` (10 conservées), changement de dossier, désassociation du poste.
- **Audit** : un fichier par session dans `audit/AAAA-MM/`, chaîné par empreintes SHA-256 et **scellé** (signature HMAC, clé réservée aux administrateurs). Il ne contient ni donnée personnelle ni nom de document. L'écran **Audit** (administrateur) affiche les événements du mois, l'état des chaînes et des scellés, les anomalies (événement modifié, supprimé, fichier supprimé, faux scellé) et le nombre d'événements non encore scellés. Les scellés se créent à chaque connexion et déconnexion d'un administrateur ; le bouton « Sceller maintenant » les force.
- **Clé d'audit** : créée avec le premier administrateur, chiffrée par le mot de passe de chaque administrateur. Pour qu'un nouvel administrateur y ait accès, le créer comme administrateur, ou réinitialiser son mot de passe depuis un compte qui détient la clé.
- **Conflits OneDrive** : si un fichier a changé depuis son chargement (autre poste, synchronisation), l'enregistrement est refusé et l'application propose de recharger.

## 8. Diagnostic

Onglet **Diagnostic → Lancer les tests**, puis **Exporter le rapport de compatibilité** : un fichier JSON par navigateur testé.
