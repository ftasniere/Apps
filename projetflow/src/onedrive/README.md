# onedrive

Réservé : accès Microsoft Graph / OneDrive.
**Toute écriture OneDrive passe par `src/onedrive/file-store.js`** (à créer) : contrôle de version (ETag),
détection de conflit (jamais d'écrasement silencieux), file d'attente hors-ligne.
