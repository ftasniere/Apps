# Données JSON et base démo

## 1. Règles

1. **Un fichier publié n'est jamais réécrit.** Toute modification crée `vNNNNNN__<session>.json`.
2. Chaque version désigne ses parents : deux versions sans descendante signalent un conflit.
3. Rien n'est effacé (suppression logique). Seules la purge et le compactage suppriment des fichiers.
4. Chaque fichier porte `schema`, `auteur`, `date`, et une empreinte du contenu pour écarter les fichiers incomplets.
5. Les dates sont en ISO 8601, les montants en centimes entiers, les références par identifiant et jamais par libellé.

Exceptions réécrites par une seule session : ses propres fichiers de verrou et de présence.

## 2. Arborescence

```text
Application/
├── index.html
└── Documentation/

Donnees/
├── depot.json                     identifiant du dépôt, version de schéma, version minimale de l'application
├── pointeur/                      000001.json → génération active (change à chaque restauration)
├── configuration/                 écriture réservée aux administrateurs (droits NTFS)
│   └── G000001/
│       ├── application/           paramètres, identité visuelle
│       ├── profils/  droits/
│       ├── familles/  metadonnees/  listes/
│       ├── statuts/  transitions/  actions/
│       ├── sources/  matrices/  modeles_import/  modeles_export/  relations/
│       ├── restitution/           tableau par défaut, filtres rapides
│       └── tableaux_de_bord/  calendriers/
├── donnees/
│   └── G000001/
│       ├── comptes/<idUtilisateur>/       identité, profils, mot de passe dérivé, clé enveloppée
│       ├── tentatives/<idUtilisateur>/    échecs de connexion (blocage)
│       ├── fiches/000/FIC-000001/         v000001__s7f3.json, v000002__a91c.json …
│       ├── commentaires/FIC-000001/<idCommentaire>/
│       ├── pieces_jointes/FIC-000001/<idFichier>.bin
│       ├── preferences/<idUtilisateur>/
│       ├── filtres_partages/
│       ├── sources_externes/<idSource>/   données des sources secondaires (jointures)
│       ├── lots/<idLot>/                  manifeste et validation d'un import
│       ├── compteurs/fiches/              réservations de numéros
│       ├── verrous/FIC-000001/<session>.json
│       ├── changements/AAAA-MM-JJ/HH/     une notification par écriture
│       ├── index/<n>/                     instantané par tranches de 1 000 fiches
│       └── journaux/AAAA-MM/
├── sources/<idSource>/{entrant,archive,rejets}/
└── sauvegardes/AAAAMMJJ_HHMMSS/   manifeste + archive
```

Les utilisateurs (§ `utilisateurs.json`) sont placés dans `donnees/` car chacun doit pouvoir changer son mot de passe.
En contrepartie, les droits NTFS ne protègent pas les comptes contre une modification hors application.

## 3. Schémas principaux

### Fiche (une version)

```json
{
  "schema": 1,
  "id": "FIC-000001",
  "version": 3,
  "parents": ["v000002__a91c"],
  "auteur": "u-0002",
  "date": "2026-03-04T09:12:00Z",
  "supprimee": false,
  "statut": "st-encours",
  "valeurs": {
    "m-titre": "Renouvellement contrat",
    "m-montant": 1250000,
    "m-region": "lv-nord",
    "m-email": { "chiffre": "base64…", "iv": "base64…", "cle": "k1" }
  },
  "echeances": [
    { "id": "ech-1", "date": "2026-04-15", "libelle": "Relance", "etat": "ouverte", "alertes": [30, 15, 7, 1, 0] }
  ],
  "liens": ["FIC-000014"],
  "evenement": { "type": "action", "action": "ac-valider", "de": "st-nouveau", "vers": "st-encours", "force": false },
  "lot": null,
  "empreinte": "sha256:…"
}
```

Le statut, l'action et les valeurs sont dans le même fichier : ils changent ensemble ou pas du tout.
La suite des versions constitue l'historique métier et technique d'une fiche.

### Métadonnée

```json
{
  "id": "m-montant", "libelle": "Montant", "type": "montant", "composant": "montant",
  "obligatoire": true, "modifiable": true, "recherche": true, "importee": true, "exportable": true,
  "indexee": true, "active": true, "historisee": true, "sensible": false, "formule": null,
  "famille": "f-financier", "ordre": 10, "format": { "decimales": 2, "devise": "EUR" },
  "droits": { "utilisateur": "lecture", "gestionnaire": "ecriture", "administrateur": "ecriture" }
}
```

Types : `texte`, `texte_long`, `entier`, `decimal`, `date`, `date_heure`, `liste`, `booleen`, `montant`,
`identifiant`, `statut`, `url`. Un nouveau type s'ajoute par un module (validation, conversion, format, composant).

### Compte

```json
{
  "id": "u-0002", "identifiant": "g.martin", "profils": ["gestionnaire"], "actif": true,
  "secret": { "algo": "PBKDF2-SHA256", "iterations": 600000, "sel": "base64…" },
  "cleEnveloppee": { "algo": "AES-GCM", "iv": "base64…", "donnee": "base64…" }
}
```

## 4. Base démo

Thème fictif « suivi de dossiers clients », généré par script à graine fixe (résultat reproductible).
Les dates sont calculées par rapport au jour de génération pour avoir toujours des échéances proches et dépassées.

| Élément | Contenu |
|---|---|
| Comptes | `admin`, `gestionnaire`, `utilisateur`, `multiprofil`, `desactive` (mots de passe de démonstration, à changer) |
| Familles | Identification, Client, Financier, Suivi |
| Métadonnées | ~24, couvrant les 12 types ; 1 calculée, 2 sensibles, 2 historisées, 2 à droits restreints |
| Listes | Région, Priorité, Type de dossier (avec une valeur désactivée) |
| Statuts | Nouveau → En cours → En attente → Validé → Clos, plus Annulé, avec un retour arrière |
| Actions | Prendre en charge, Demander un complément, Valider, Clore, Rouvrir, Annuler |
| Fiches | 200, dont supprimées, liées, en retard |
| Commentaires | ~300, dont 5 avec pièce jointe |
| Source secondaire | 40 clients, dont certains sans dossier et des dossiers sans client (4 types de jointure) |
| Tableaux de bord | « Pilotage » (G, A) et « Mon activité » (tous) |
| Calendrier | Jours fériés français 2026 et 2027 |
| Fichiers d'import | Un par format (XLSX, XLS, CSV, JSON, XML, YAML, TXT), avec doublons, erreurs et absences |

Un second jeu « performance » (10 000 puis 50 000 fiches) sert aux mesures du prototype.
