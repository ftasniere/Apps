# Architecture

## Exécution sans serveur

`index.html` charge `src/main.js` (module ES). Les navigateurs bloquent les modules en `file://` ; `npm run build` produit donc `dist/projetflow.html`, un fichier autonome (JS + CSS inlinés) à ouvrir en double-clic. `npm run dev` n'est qu'un confort de développement.

## Couches

| Couche         | Dossier                 | Rôle                                                   |
| -------------- | ----------------------- | ------------------------------------------------------ |
| Interface      | `src/ui`, `src/modules` | Composants, layouts, vues                              |
| Noyau          | `src/core`              | Routeur (hash), store, notifications, erreurs, profils |
| Données        | `src/data`              | Schémas versionnés, migrations, repositories           |
| Accès OneDrive | `src/onedrive`          | Microsoft Graph ; **seul `file-store.js` écrit**       |
| Sécurité       | `src/security`          | Authentification, contrôle d'accès                     |

## Cycle de vie

`createApp()` (src/app.js) assemble store, notifications, routeur et coquille ; `start()` monte l'UI, installe la gestion globale des erreurs et démarre le routeur.

## À venir (hors lot initial)

Validation d'accès OneDrive à l'ouverture, sélection du répertoire par l'Administrateur (référence en IndexedDB), `file-store.js` (ETag, conflits, hors-ligne), remplacement du stockage provisoire des comptes par `users.json`, schémas et migrations.
