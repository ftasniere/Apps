import { newDocumentRecord } from '../documents-defaults.js';
import { DATA_FILES } from '../files.js';

/**
 * documents.json v1 → v2 : module « Documentation projet ». Les références créées par les modèles de projet reçoivent les valeurs
 * par défaut du nouveau modèle (version 1.0, confidentialité interne, code `DOC-nnn` par projet, type « autre » si absent) ;
 * toute valeur existante est conservée. Ajoute `templates` et `documentSettings`. Pure, idempotente, sans perte.
 */
export function migrateDocumentsV1ToV2(envelope) {
  const next = structuredClone(envelope);
  for (const name of DATA_FILES.documents.collections) if (!(name in next)) next[name] = [];
  if (!Array.isArray(next.documents)) return next; // collection invalide : conservée telle quelle pour être détectée
  const sequence = new Map();
  next.documents = next.documents.map((doc) => {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return doc;
    const n = (sequence.get(doc.projectId) ?? 0) + 1;
    sequence.set(doc.projectId, n);
    const complete = newDocumentRecord(doc, {
      id: doc.id,
      now: doc.createdAt ?? envelope.updatedAt ?? '1970-01-01T00:00:00.000Z',
      actorId: doc.createdBy ?? null,
      code: `DOC-${String(n).padStart(3, '0')}`,
    });
    return { ...complete, ...doc, code: doc.code ?? complete.code };
  });
  return next;
}
