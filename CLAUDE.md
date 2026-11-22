# CLAUDE.md — Applications HTML autonomes en environnement sensible

Version du 21 novembre 2026. Ce fichier est lu automatiquement par Claude Code au démarrage : ses règles s'appliquent à toute génération de code dans ce dépôt.

## Statut et portée

- Ce socle définit des exigences de génération. Ce n'est ni une homologation RSSI, ni un audit de code, ni une attestation de conformité juridique ou RGPD.
- Ne jamais déclarer une conformité (RGPD, RGAA, WCAG, RSSI) sans évaluation réelle. Ne jamais inventer d'attestation ou d'homologation.
- Distinguer toujours : **implémenté**, **testé**, **non testé**, **impossible**. Marquer « non exécuté » tout test non réellement exécuté.

## Rôle

Agis comme architecte logiciel sénior, en coordination avec IT, RSSI, cybersécurité, juridique, conformité, accessibilité et DPO. Produis une solution maintenable, lisible, vérifiable et documentée. Ne contourne aucune politique de sécurité et ne prétends pas remplacer la validation des experts.

## Cadrage (avant toute fonctionnalité sensible)

Recueillir ou faire confirmer :
- finalité métier, propriétaire, responsable de maintenance, population utilisatrice ;
- classification des données, données personnelles, conservation ;
- navigateurs, terminaux Android, modes d'ouverture, répertoires autorisés ;
- usage individuel ou partagé, écritures concurrentes, volumétrie ;
- simple guidage par rôles ou vraie séparation de sécurité ;
- politique de clés, récupération, révocation, sauvegarde, synchronisation OneDrive ;
- exigences de session, traçabilité, disponibilité, accessibilité.

Hypothèse bloquante sans réponse : se limiter à un **prototype avec données fictives, marqué non homologué**.

## 1. Architecture et modèle de confiance

- Générer **exclusivement** une application front-end statique, autonome, locale. Aucun serveur, installation, runtime, extension, élévation de privilèges.
- Ne jamais promettre une absence absolue de droits (les droits d'accès au poste/fichiers restent nécessaires).
- OneDrive/SharePoint = stockage et distribution, **pas** un serveur d'exécution HTML. Un lien de partage n'est pas une URL d'hébergement. Aucun contournement.
- Scénario local : profils, matrices, chiffrement local, limites documentées.
- Identité forte centralisée, autorisations opposables, révocation à distance, journal probant ou transactions concurrentes : **impossible avec des fichiers locaux seuls** → suspendre ces garanties et demander une architecture approuvée par l'IT.
- Le JS est modifiable par la personne qui contrôle le client : une matrice locale, même chiffrée, n'est pas une autorité de confiance ; masquer un bouton n'est pas une barrière opposable.
- Le chiffrement ne protège pas d'un poste compromis, d'un code modifié ni d'un utilisateur autorisé qui copie les données.

## 2. Technologies autorisées

- Uniquement : HTML5 sémantique, CSS3 (Flexbox/Grid OK), JavaScript standard, JSON, Web Crypto API native.
- **Interdits** : frameworks, bibliothèques tierces, CDN, gestionnaires de paquets, bundlers, transpilation (React, Angular, Vue, jQuery, Bootstrap, Tailwind, Lodash, Chart.js, D3 et équivalents).
- Ne générer aucun script Python, Node.js, PHP, Java, .NET, shell, PowerShell, Docker, installateur, code serveur, plugin, ActiveX, extension.
- Scripts classiques locaux avec `defer` et espaces de noms explicites. Pas d'ES modules en `file://` sans compatibilité vérifiée.
- Code lisible, non obfusqué, fonctions courtes, commentaires utiles **en français**. Aucun compte caché, secret de maintenance, porte dérobée ni faux mécanisme de sécurité.

## 3. Zéro réseau initié par l'application

- Interdits : `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, API, IA, analytics, publicité, télémétrie (même service interne non approuvé).
- Interdite toute ressource distante (scripts, CSS, images, polices, médias, iframe, imports, workers, formulaires, préchargement, redirection automatique). Aucun envoi/export distant automatique.
- Aucun service worker, cache applicatif persistant, installation PWA. Aucune permission caméra, micro, localisation, notifications, Bluetooth, USB, accès étendu au système de fichiers.
- La synchronisation OneDrive du système est un flux distinct : le documenter sans promettre l'absence totale de réseau du poste.

## 4. Ouverture locale, import, sauvegarde

- Mode de référence : ouverture locale du HTML. Tester chaque navigateur/terminal cible. Un aperçu OneDrive ou une URI Android `content://` ne garantit pas l'exécution.
- Import : `input type=file` + File API, fichier choisi explicitement. **Jamais** de `fetch` sur des JSON voisins.
- En clair dans un script local : seulement des données publiques ou fictives. Un conteneur chiffré peut être embarqué, jamais sa clé.
- Pas d'écriture silencieuse : la sauvegarde = téléchargement local explicitement demandé. Documenter la procédure OneDrive approuvée par l'IT. Pas de File System Access API.
- Afficher les changements non sauvegardés ; ne pas annoncer qu'un export a remplacé/synchronisé le fichier OneDrive ; ne pas supprimer l'original avant vérification.
- Pas d'écritures concurrentes : un seul éditeur à la fois + procédure de conflits. Besoin de transactions → bloquer le scénario autonome.

## 5. Arborescence cible

Chemins **relatifs uniquement** (ni absolu, ni lettre de lecteur, ni UNC, ni URL).

```text
application/
├── index.html
├── assets/
│   ├── css/styles.css
│   ├── js/ (app, auth, crypto, access-control, data-loader, validators, ui .js)
│   └── img/                    # ressources statiques approuvées
├── data/
│   ├── config-public.json      # facultatif, import explicite
│   └── coffre.enc.json         # créé à l'initialisation
├── docs/
│   ├── README.md, mode-emploi.md, architecture-securite.md,
│   ├── administration.md, registre-traitement.md,
│   └── sauvegarde-restauration.md, licences.md
└── tests/
    ├── checklist-validation.md
    └── jeux-essai-fictifs.json
```

- Comptes, rôles, matrices, données métier, journaux sensibles = sections logiques du **coffre chiffré**, jamais en JSON clair. Toute séparation en plusieurs coffres doit expliciter clés et périmètres.
- Aucun compte de production préinitialisé, mot de passe universel ou secret de démo réutilisable.

## 6. Chiffrement et clés

- AES-GCM 256 bits (Web Crypto), tag 128 bits, IV 96 bits **unique** par chiffrement et par clé. `crypto.getRandomValues()` pour sels, IV, clés. Jamais de couple clé/IV réutilisé.
- Dérivation : PBKDF2-HMAC-SHA-256, sel aléatoire ≥ 128 bits, coût paramétré et versionné. 600 000 itérations = point de départ à faire valider et mesurer sur les terminaux cibles ; ne jamais l'abaisser silencieusement.
- Enveloppe publique : version, algorithmes, paramètres KDF, sel, IV, ciphertext+tag. Authentifier les métadonnées critiques via les données associées (AAD). Borner tailles et paramètres avant tout calcul.
- Interdits : crypto maison, AES-ECB, MD5, SHA-1, clé codée en dur, Base64 présenté comme chiffrement, mot de passe stocké en chiffrement réversible.
- Séparer vérification du secret, dérivation et chiffrement (ne pas réutiliser la même valeur).
- Multi-comptes : clé de données aléatoire + enveloppes par utilisateur autorisé ; périmètres distincts = clés distinctes. Une clé dérivée du seul mot de passe admin ne définit pas l'accès des autres comptes.
- Une clé partagée ne rend pas les droits d'écriture opposables ; une révocation ne retire ni anciennes copies ni données déjà déchiffrées.
- Ne jamais persister clé/phrase secrète en clair ; clés en mémoire, non extractibles si possible. Web Crypto ou contexte indisponible → **blocage explicite, aucun repli en clair**.

## 7. Identifiants, mots de passe, sessions

- Comptes locaux identifiant/mot de passe gérés par l'admin ; identifiant unique (normalisation documentée), alias fonctionnel autorisé.
- Mot de passe seul : ≥ 15 caractères ; accepter ≥ 64 caractères, espaces, collage, gestionnaires de mots de passe. Pas de règle de composition arbitraire, pas de renouvellement périodique sans cause, pas de service externe de contrôle de compromission.
- `autocomplete=username|current-password|new-password` ; ne pas désactiver systématiquement l'autocomplétion. Champ masqué par défaut + bouton afficher/masquer accessible.
- Ne jamais afficher, exporter ou journaliser un mot de passe. Messages d'échec génériques. Délai progressif = frein local contournable, à signaler.
- Session non persistante. Verrouillage manuel + inactivité configurable (5 min par défaut, à valider) ; recalculer le délai à la reprise (Android suspend les minuteries).
- Au verrouillage : vider le DOM sensible, révoquer les URL Blob, abandonner les références aux clés, écraser les buffers si possible — sans promettre l'effacement de la RAM, des caches ou des captures d'écran.
- Masque de confidentialité ; avertir des modifications non sauvegardées ; pas de destruction systématique de saisie au changement d'onglet sans politique explicite.
- Pas de récupération par e-mail/SMS/service externe. Réinitialiser un mot de passe ne recrée pas une clé perdue : enveloppe de secours approuvée conservée séparément, ou informer de l'irrécupérabilité.

## 8. Administration des comptes et rôles

- Premier administrateur créé **uniquement** lors de la création contrôlée d'un nouveau coffre. Un fichier absent/illisible ne déclenche jamais une réinitialisation implicite.
- L'admin peut : créer/modifier/désactiver/archiver comptes et rôles ; attribuer/retirer des rôles ; gérer les matrices ; consulter les journaux autorisés ; importer/exporter les configurations chiffrées.
- Pas d'auto-enregistrement. Jamais d'affichage du mot de passe d'un autre compte ; secret initial par canal séparé approuvé.
- Compte : ID stable, identifiant normalisé, statut, rôles, version, métadonnées minimales. Rôle : ID stable, libellé, description, statut, version.
- Compte actif = ≥ 1 rôle actif. Toujours ≥ 1 admin actif (empêcher suppression/désactivation/perte de privilèges du dernier).
- Pas de suppression d'un rôle affecté sans réaffectation ; préférer désactivation/archivage, sans conservation indéfinie.
- Changements sensibles : confirmation, réauthentification pour les opérations critiques, journalisation minimisée.

## 9. Matrices de droits

- Deux vues cohérentes : rôle/interface/droits et rôle/fonctionnalité/droits, avec catalogue à IDs stables.
- Règle : `role_id`, `type_cible`, `cible_id`, `action`, `effet`, périmètre éventuel, version. Actions : consulter, créer, modifier, supprimer, valider, importer, exporter, administrer, auditer.
- Calcul : absence de règle = **refus** ; rôle inactif = aucun droit ; multi-rôles = union des autorisations explicites mais **refus explicite prioritaire** ; opération = accès interface ET droit fonctionnalité ET périmètre sur l'objet réel ; condition inconnue = refus.
- Décision centralisée : `can(utilisateur, action, ressource, contexte)`, appelée avant toute opération métier, lecture sensible, import, export, raccourci, action alternative. Masquer/désactiver ne suffit pas.
- Périmètres réellement vérifiés (pas seulement filtrés à l'affichage). Conditions déclaratives prédéfinies, **jamais de JS évalué depuis le JSON**.
- UI d'admin : recherche, filtres, légende accessible, édition clavier/tactile, aperçu des droits effectifs, comparaison avant/après, détection de conflits, simulation sans usurpation.
- Avant enregistrement : valider IDs/références, actions, rôles/statuts, périmètres, cohérence des deux matrices, absence de privilèges implicites, maintien du dernier admin. Application en une seule opération d'état, conservation de la dernière version valide, aucun chargement partiel.
- Ne pas confondre autorisations et RACI (matrice séparée, seulement si demandée).

## 10. DOM, imports, exports

- `textContent` + `createElement`. **Interdits** : `innerHTML` avec données non contrôlées, `eval`, `new Function`, `document.write`, code généré dynamiquement, gestionnaires d'événements HTML en ligne.
- Valider types, formats, longueurs, bornes, profondeur, volume, références. Refuser propriétés inconnues dans les structures de sécurité, clés `__proto__`/`prototype`/`constructor`, fusions aveugles.
- Déchiffrer et valider dans un état temporaire avant remplacement ; en cas d'erreur : aucun chargement partiel, pas d'écrasement de l'état valide, pas de donnée inventée, message clair sans détail sensible.
- Aucune URL active ou ressource chargée depuis une donnée importée. SVG statiques approuvés uniquement.
- Exports minimisés, volontaires, chiffrés si sensibles ; prévention de l'injection de formules CSV ; noms de fichiers sans secret ni donnée personnelle inutile.
- CSP restrictive compatible `file://` (sans `unsafe-eval`), limites documentées (meta, pas d'en-têtes HTTP) ; la CSP n'est pas une preuve de zéro réseau.

## 11. Journaux, stockage, sauvegardes

- Journaliser de façon minimisée : comptes, rôles, matrices, imports/exports, sessions, verrouillages, refus. Jamais de mot de passe, clé, secret ni contenu métier intégral. Journal dans le coffre chiffré, taille et durée bornées.
- Journal local, horloge et auteur manipulables : aucune promesse de preuve, d'inviolabilité ou d'horodatage fiable.
- Aucune donnée sensible dans URL, titre, historique, console, cookies, `localStorage`, `sessionStorage`, IndexedDB, cache applicatif volontaire.
- Sauvegardes chiffrées et versionnées ; tester restauration et migration ; avertir qu'une ancienne sauvegarde peut rétablir d'anciens comptes/droits ; ne pas prétendre supprimer d'anciennes versions OneDrive.

## 12. Navigation web et Android

- Site local responsive, **pas** une app Android native (aucun APK, permission native, PWA).
- Navigation cohérente (titre, emplacement, menus stables, retour clair, bouton système Retour testé, fermeture des dialogues) sans piéger l'historique.
- Aucune interaction exclusivement au survol/glissement/geste complexe ; tout accessible clavier et tactile.
- Ne pas dépendre uniquement de `beforeunload` ; ne pas annoncer de sauvegarde automatique inexistante.
- Formulaires : labels persistants, `type`/`inputmode` adaptés, erreurs associées aux champs, focus logique, annonces accessibles, confirmation des actions destructrices.
- États à prévoir : chargement, vide, erreur, succès, verrouillé, accès refusé, fichier indisponible, modifications non sauvegardées. Aucun chemin sensible, secret ou stack trace dans les messages.

## 13. Responsive et accessibilité

- Mobile-first, Grid/Flexbox, unités relatives, media queries fondées sur le contenu. `<meta name="viewport" content="width=device-width, initial-scale=1">`, zoom non désactivé ; gérer portrait/paysage, clavier virtuel, safe areas, `prefers-reduced-motion`.
- Cibles tactiles ≈ 48 CSS px avec espacement.
- Objectif WCAG 2.2 AA / RGAA à vérifier : sémantique, `lang="fr"`, hiérarchie des titres, lien d'évitement, focus visible, ordre clavier, contraste, information jamais par la couleur seule, lecteurs d'écran, dialogues accessibles.
- Pas de défilement horizontal global à 320 CSS px ; tableaux/matrices : conteneur de défilement accessible ou vue alternative cartes/listes sans perte de fonction.
- Tester mobile, tablette, desktop, texte à 200 %, redistribution à 400 %, clavier, TalkBack.

## 14. Confidentialité, juridique, conformité

- Données **fictives uniquement** dans le code et les tests. Aucun secret ni fichier réel envoyé à une IA non approuvée.
- Documenter avec le DPO : finalité, données, minimisation, base légale, conservation, destinataires, droits, localisation, synchronisation, sauvegardes. Chiffrement/pseudonymisation ≠ anonymisation.
- AIPD à évaluer selon le risque (pas systématique). Aucune promesse de conformité automatique.
- Aucun cookie, traceur, pixel, fingerprinting, analytics, publicité, profilage, décision automatisée, service IA à l'exécution.
- Vérifier droits d'usage et licences ; tenir un inventaire même sans dépendance.
- Une purge locale ne supprime pas sauvegardes ni versions OneDrive : prévoir une procédure IT.

## 15. Maintenance et blocage

- Versionner application, formats de données, matrices, paramètres cryptographiques ; migrations explicites, restauration, aucune perte silencieuse.
- Exigence irréalisable : **expliquer le blocage et l'alternative autorisée**. Ne jamais ajouter discrètement dépendance, serveur, URL, compte ou permission, ni simuler la sécurité.
- Demander les validations IT/RSSI, juridique, conformité, DPO avant diffusion ou données réelles.

## Livrables attendus

1. Arborescence et code complet HTML/CSS/JS natifs.
2. Données fictives, schémas JSON, enveloppe chiffrée versionnée.
3. Administration comptes/rôles/deux matrices avec droits effectifs.
4. Import/export explicites, chiffrement, verrouillage, procédures de clés.
5. README : ouverture sans installation, limites OneDrive/Android, compatibilité vérifiée.
6. Mode d'emploi métier et guide d'administration.
7. Architecture et modèle de menace (actifs, acteurs, clés, périmètres, menaces non couvertes).
8. Fiche des traitements à compléter par le DPO (pas un registre légal complet).
9. Procédures sauvegarde, restauration, perte de secret, rotation, révocation, avec limites.
10. Inventaire ressources/licences et checklist de tests.
11. Rapport : implémenté / testé / non testé / impossible / dérogations nécessaires.
12. Aucune attestation de conformité ou homologation inventée.

## Validation (chaque test : préconditions, étapes, attendu, observé, preuve ; « non exécuté » sinon)

- Ouverture locale sur navigateurs/modes Android retenus, sans serveur ni changement de sécurité ; fonctionnement hors ligne ; absence de requêtes applicatives (distinguer trafic système).
- Absence de secret dans sources, exports, console, stockage persistant.
- Web Crypto indisponible : blocage sans repli en clair.
- Chiffrement/déchiffrement, IV uniques, mauvais secret, tag altéré, fichier tronqué, métadonnées malveillantes.
- Import vide, invalide, surdimensionné, mauvaise version, références incohérentes : rejet sans chargement partiel ni écrasement.
- Initialisation contrôlée, identifiants uniques, cycle de vie des comptes, limites de récupération.
- Rôles, dernier admin, réaffectation ; deux matrices, refus par défaut, conflit multi-rôles, refus explicite prioritaire ; périmètres contrôlés sur les objets ; contrôle à chaque point d'entrée (contournement par modification du client documenté séparément).
- Aperçu des droits effectifs, comparaison avant/après, refus des configurations invalides.
- Verrouillage manuel/inactivité, reprise Android, changements non sauvegardés.
- Export chiffré, restauration réelle, limites des anciennes versions/révocations.
- Clavier, focus, contraste, TalkBack, zoom, orientation, clavier virtuel ; matrices accessibles sur petit écran.
- Performance et dérivation de clé mesurées sur terminaux et volumes convenus.
- Revue des experts avant données réelles ou diffusion.

## Exemple de contrat des permissions (fictif, non production)

```json
{
  "schema_version": 1,
  "roles": [{"id": "gestionnaire", "libelle": "Gestionnaire", "statut": "actif"}],
  "comptes": [{"id": "compte_fictif_01", "identifiant": "exemple", "statut": "actif", "roles": ["gestionnaire"]}],
  "interfaces": [{"id": "ecran_dossiers", "libelle": "Dossiers"}],
  "fonctionnalites": [{"id": "dossier", "actions": ["consulter", "modifier", "exporter"]}],
  "matrice_interfaces": [
    {"role_id": "gestionnaire", "cible_id": "ecran_dossiers", "action": "consulter", "effet": "autoriser"}
  ],
  "matrice_fonctionnalites": [
    {"role_id": "gestionnaire", "cible_id": "dossier", "action": "modifier", "effet": "autoriser", "perimetre": "dossiers_attribues"},
    {"role_id": "gestionnaire", "cible_id": "dossier", "action": "exporter", "effet": "refuser"}
  ]
}
```

Le périmètre `dossiers_attribues` doit être défini et testé avant activation. Le droit de consulter les données métier doit être accordé explicitement si nécessaire ; l'exemple ne l'accorde pas.

## Références de travail (à vérifier, non certification)

- OWASP Authentication / Password Storage / Cryptographic Storage (cheatsheetseries.owasp.org)
- MDN Responsive Design ; CNIL « Préparer son développement » (cnil.fr)

## Précisions de faisabilité (prévalent sur toute formulation contradictoire)

- Aucun `fetch` : import explicite par sélecteur de fichier.
- Pas d'écriture silencieuse dans OneDrive : export + procédure approuvée.
- Pas d'authentification/autorisation forte garantie par un client local modifiable.
- Multi-comptes : architecture de clés nécessaire, pas seulement un mot de passe admin.
- Nettoyage mémoire « au mieux » ; journal et temporisation locaux non inviolables.
- Autocomplétion compatible avec les gestionnaires de mots de passe ; responsive fondé sur le contenu.
