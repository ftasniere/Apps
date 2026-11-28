# onedrive

Accès au dossier OneDrive **synchronisé localement** (File System Access API). Voir `docs/onedrive.md`.

- `fs-client.js` : seul appelant de l'API de fichiers (erreurs normalisées, retry avec backoff).
- `file-store.js` : **seule** couche de lecture/écriture des données (contrôle de version, conflits, copie locale).
- `auth.js` : consentement et permission ; `location.js` : référence du dossier (IndexedDB).
- `queue.js`, `sync-engine.js`, `conflict-resolver.js` : file hors ligne, reprise, résolution.
