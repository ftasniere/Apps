# data

- `schemas/` : schémas JSON versionnés.
- `migrations/` : une migration obligatoire par changement de schéma.
- `repositories/` : accès aux données métier (via `onedrive/file-store.js` uniquement).

Aucune donnée métier codée en dur dans les sources.

`schemas/projects.schema.json` documente le modèle projet (voir `docs/projects.md`) ; le validateur d'exécution est `modules/projects/project-validator.js`.
`schemas/tasks.schema.json` documente le planning (voir `docs/planning.md`).
