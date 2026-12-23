# Prototype P0 : mode d'emploi et protocole d'essai

Le livrable est un seul fichier, [`dist/index.html`](../dist/index.html). Il ne demande ni installation ni Internet.

**N'utiliser que des données fictives** : ce prototype n'a ni comptes, ni droits, et un mot de passe unique par dépôt.

## Préparation

1. Créer un dossier **vide** sur le partage réseau, réservé aux essais.
2. Copier `index.html` sur le partage et sur au moins deux postes Windows.
3. Ouvrir le fichier dans Chrome ou Edge, choisir le dossier d'essais, autoriser la modification.
4. Au premier lancement, choisir un mot de passe (8 caractères au moins) : le dépôt est créé avec 12 fiches.
   Les autres postes ouvrent le même dossier avec ce mot de passe.

Donner à chaque poste un nom différent : il apparaît dans les verrous et dans le rapport.

## Déroulement

| Critère | À faire |
|---|---|
| 1 | Ouvrir depuis le partage puis depuis le disque local, avec Chrome et avec Edge |
| 2 | Fermer le navigateur, rouvrir : le bouton « Rouvrir » doit suffire (noter les demandes d'autorisation) |
| 3 | Vérifier qu'aucune stratégie de l'entreprise ne bloque l'écriture |
| 4 | Diagnostic : « Participer » sur les postes, puis « Mesurer la visibilité » depuis un autre poste ou onglet |
| 5 | « Essayer les verrous », 1 000 essais au total (plusieurs séries possibles) |
| 6 | « Écritures concurrentes », 100 essais |
| 7 | Modifier une fiche, saisir, couper le réseau ou fermer le navigateur, puis rouvrir et cliquer « Modifier » |
| 8 | Générer 200, puis 1 000, puis 10 000 fiches ; « Mesurer la lecture » **depuis un autre poste** |

Terminer par « Vérifier fichiers et chiffrement » sur chaque poste, noter les verdicts et « Produire le rapport ».

- Les mesures et verdicts sont conservés sur le poste qui les a saisis. Coordonner depuis un seul poste.
- Mesurer la visibilité **avant** les verrous : l'attente du verrou en dépend. Elle vaut 22 s avant la mesure.
  Les postes déjà ouverts gardent leur ancienne valeur jusqu'à leur réouverture.
- Durée d'une série de verrous : environ (attente + 1 s) par essai, soit 6 à 7 h pour 1 000 essais à 22 s,
  et environ 1 h si l'attente tombe à 3 s. Laisser les onglets visibles : un onglet masqué est ralenti par le navigateur.
- Plusieurs onglets d'un même poste partagent le cache réseau : ils ne remplacent pas plusieurs postes.

## Ce qui a été vérifié hors Windows

- Tests unitaires avec un partage simulé à visibilité retardée (`npm test`).
- Parcours complet dans Chromium sous Linux, sur le stockage privé du navigateur (`npm run e2e`).

Rien n'a été vérifié avec un partage SMB, avec Chrome ou Edge sous Windows, ni avec le vrai sélecteur de dossier.
C'est l'objet des essais ci-dessus.

## Limites du prototype

- Pas de comptes, profils, droits, journal ni sauvegarde (phase P1).
- La liste ne relit pas automatiquement les changements : bouton « Actualiser ».
- L'index est mesuré mais pas encore utilisé par la liste.

## Développement

```bash
npm install
npm test          # moteurs et protocole
npm run build     # produit dist/index.html
npm run e2e       # demande Playwright et Chromium
```
