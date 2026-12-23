# Algorithmes

## 1. Enregistrement d'une fiche

```text
enregistrer(fiche, base, saisie):
  contrôler droits (champ par champ), obligatoires, types
  têtes ← versions sans descendante
  si têtes ≠ {base} : conflit(base, tête, saisie)
  écrire v(base+1)__session ; fermer ; relire ; vérifier l'empreinte
  écrire la notification dans changements/
  après le délai de visibilité : relire le dossier
  si plusieurs têtes : ouvrir un conflit
```

La détection ne dépend pas des délais : un conflit invisible à l'écriture est découvert à toute lecture ultérieure,
car les deux fichiers existent. En attendant, la tête affichée est choisie de façon déterministe (date, puis session).

**Fusion à trois voies** (base, mienne, autre), champ par champ : modifié d'un seul côté → repris ;
modifié des deux côtés à l'identique → repris ; sinon → choix de l'utilisateur. La version résultante a deux parents.

## 2. Verrou coopératif

Soit D le délai de visibilité du partage. L'attente vaut au moins 2 D + une marge.

```text
acquérir(fiche):
  si un autre verrou valide est « détenu » : refuser (attendre / lecture seule)
  écrire verrous/fiche/<session>.json {utilisateur, état: demande, jeton aléatoire}
  attendre
  relire les autres verrous valides
  si l'un est « détenu », ou a un jeton plus petit : retirer le mien, refuser
  passer à « détenu »
  si la relecture et la promotion ont pris plus que la marge : retirer le mien, refuser
  renouveler tous les durée/3
libérer : ne supprimer que son propre fichier
```

- Une session qui n'a pas vu une demande concurrente est alors forcément vue comme détentrice par celle-ci.
  La garantie tient seulement si D reste sous la valeur mesurée ; au-delà, l'algorithme 1 détecte le conflit.
- Les heures des postes ne sont jamais comparées. L'expiration compare la date de modification du verrou à celle
  d'un fichier témoin qu'on vient d'écrire (à valider sur le serveur réel).
- Un fichier de verrou illisible (en cours d'écriture) compte comme détenu tant qu'il est récent.
- Le formulaire s'ouvre tout de suite ; le verrou se confirme en arrière-plan.
- La saisie est gardée en brouillon chiffré sur le poste, puis revalidée par l'algorithme 1.

## 3. Numéro de fiche

Réserver `compteurs/fiches/000124__session` ; après le délai, la plus petite session garde le numéro, les autres
prennent le suivant. Un import réserve un bloc. Les réservations ne sont jamais supprimées : pas de réutilisation
(des trous sont possibles). Si deux créations reçoivent malgré tout le même numéro, les deux racines sont détectées
comme des têtes et l'une est renumérotée avec trace.

## 4. Synchronisation et index

- Ouverture : charger l'instantané d'index, puis rejouer les changements postérieurs ; ensuite, cache IndexedDB chiffré.
- En session : lire périodiquement les nouveaux fichiers de `changements/` (période réglable, ~10 s).
- Compactage : un administrateur publie un nouvel instantané ; l'ancien reste jusqu'à validation du nouveau.
- Contrôle complet à la demande : reconstruire l'index depuis les fiches (les fiches font foi).

## 5. Droits

`droit(utilisateur, champ) = max(droit(profil, champ))` avec aucun < lecture < écriture.
Un seul point de contrôle, appelé par l'affichage, la recherche, le tri, l'export, les tableaux de bord,
l'historique, les jointures et l'écriture. Un champ non lisible n'est ni affiché, ni filtrable, ni agrégé.
Un champ calculé n'est lisible que si toutes ses sources le sont.

## 6. Authentification et chiffrement

- Mot de passe : PBKDF2-SHA-256 (600 000 itérations, sel par compte) → vérificateur et clé d'enveloppe distincts (HKDF).
- Une clé de données AES-256-GCM, chiffrée pour chaque compte avec sa clé d'enveloppe ; un nouveau vecteur par valeur.
- Changer son mot de passe ré-enveloppe la clé. Réinitialisation par l'administrateur, qui détient la clé.
- Clé de secours imprimée et conservée hors du partage : sans elle, la perte de tous les accès administrateur est définitive.
- Retirer réellement l'accès à une ancienne personne suppose de changer la clé et de rechiffrer.
- Blocage après 5 échecs : fichiers dans `tentatives/`. Efficace dans l'application seulement.
- Déconnexion : minuteur d'inactivité, effacement des clés en mémoire, brouillon conservé.

## 7. Recherche

- Filtre = arbre `{op: ET|OU, enfants: [...]}` ou feuille `{champ, comparateur, valeur}`.
- Texte normalisé (casse, accents) ; exact, commence par, contient ; comparaisons par type.
- Évaluation dans un Worker sur l'index en mémoire ; index inversés pour listes et statuts ; résultats virtualisés.

## 8. Champs calculés

Analyseur maison produisant un arbre syntaxique : `+ - * /`, comparaisons, `SI`, `SOMME`, `ARRONDI`, `JOURS`,
`JOURS_OUVRES`, `SEMAINE`. Jamais d'`eval`. Contrôle des types à la saisie de la formule, graphe de dépendances,
refus des cycles, recalcul dans l'ordre topologique, résultat d'erreur explicite (division par zéro, valeur absente).

## 9. Jointures

Jointure par hachage pour l'égalité (normalisation selon le type de comparaison), puis conditions supplémentaires.
Les autres comparateurs utilisent une boucle imbriquée avec un plafond. INNER, LEFT, RIGHT, FULL ; correspondances
multiples : toutes les lignes, la première ou un agrégat, au choix du modèle ; absences : vide ou valeur par défaut.
Plusieurs sources secondaires s'enchaînent, avec aperçu et comptage avant enregistrement.

## 10. Import

```text
lire (détection d'encodage, dates Excel, nombres français) → appliquer la matrice → valider chaque ligne
→ rapprocher sur la clé (nouveau / mise à jour / inchangé / doublon / absent) → prévisualiser
→ confirmer → écrire les versions marquées du lot → écrire « lot validé » → journal, rejets, archivage
```

- Les versions d'un lot non validé sont ignorées : un import interrompu ne laisse pas un état à moitié appliqué.
- Désactivation des absents : désactivée par défaut, seuil d'alerte (ex. 10 %), confirmation avec le nombre,
  refus si le fichier est vide ou si une colonne clé manque.
- Fiche verrouillée ou modifiée entre-temps : ligne rejetée avec motif.
- Répertoire surveillé : scrutation, fichier pris quand sa taille est stable, réservation (algorithme 2) contre
  le double import, empreinte contre la réimportation.

## 11. Conversion de type

Simuler sur toutes les valeurs, classer (sans perte / avec perte / impossible), montrer des exemples, confirmer,
puis convertir en un lot. Les valeurs impossibles restent dans la version précédente et sont listées.

## 12. Statuts et actions

Actions proposées = actives ∩ autorisées ∩ transition permise depuis le statut courant. Confirmation si retour
arrière (ordre inférieur) ou statuts induits différents. Annulation : événement compensatoire qui référence
l'action annulée ; rétablir le statut précédent seulement si aucun changement n'a eu lieu depuis, sinon le demander.

## 13. Dates, alertes, agrégats

- Semaine ISO 8601 ; jours calendaires en dates civiles (insensibles à l'heure d'été).
- Jours ouvrés : hors week-ends et calendrier des fériés ; Pâques calculé pour les fêtes mobiles.
- Alerte : échéance ouverte et `0 ≤ jours restants ≤ seuil` ; dépassée si `< 0` ; aucun changement de statut.
- Agrégats : nombre, occurrences, distincts, somme, moyenne, min, max, médiane ; valeurs vides exclues et signalées.

## 14. Sauvegarde, restauration, purge

- Sauvegarde : drapeau de maintenance, attente de la fin des écritures, copie avec manifeste (taille et SHA-256),
  relecture de contrôle. Archive découpée si volumineuse.
- Restauration : vérifier le manifeste, écrire une **nouvelle génération**, contrôler les références, publier le
  pointeur après confirmation. L'ancienne génération reste disponible pour revenir en arrière.
- Les postes ouverts détectent le changement de génération ou le drapeau et passent en lecture seule.
- Purge (rétention) : simulation, rapport, sauvegarde obligatoire, confirmation, trace. Les compteurs sont conservés.
  Les sauvegardes suivent leur propre durée de conservation.
