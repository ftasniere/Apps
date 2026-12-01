/** Versionnage : nouvelle version (motif obligatoire), historique, comparaison de métadonnées, restauration non destructive. */
import { AppError } from '../../core/errors.js';
import { LIMITS, VERSIONED_FIELDS, compareVersions, diffVersions, nextVersion, snapshotOf } from './document-model.js';
import { invalid, rule } from './document-context.js';

const VERSIONABLE = new Set(['validated', 'published', 'obsolete']);
const RESTORABLE = new Set(['draft', 'validated', 'published', 'obsolete']);
const reasonOf = (reason) => {
  const text = String(reason ?? '').trim();
  if (!text) throw invalid({ reason: 'Le motif de modification est obligatoire.' }, '');
  return text;
};

/** Passe à la version suivante : l'état courant est conservé en instantané, le document redevient un brouillon. */
function advance(doc, { stamp, actor, reason, bump, fields = null }) {
  const snapshot = snapshotOf(doc, { at: stamp, byId: actor, reason });
  return {
    ...doc,
    ...(fields ?? {}),
    version: nextVersion(doc.version, bump),
    status: 'draft',
    isLatest: true,
    reviewedAt: null,
    validatedAt: null,
    publishedAt: null,
    validation: null,
    lock: null,
    versions: [...(doc.versions ?? []), snapshot].slice(-LIMITS.versions),
  };
}

export function createDocumentVersionService(ctx) {
  const { auth } = ctx;
  const snapshotFor = (doc, version) =>
    version === doc.version
      ? snapshotOf(doc, { at: doc.updatedAt, byId: doc.updatedBy })
      : (doc.versions ?? []).find((v) => v.version === version);

  return {
    /** Version courante en tête, puis les versions antérieures. */
    async history(id) {
      const doc = await ctx.load(id);
      const current = { ...snapshotOf(doc, { at: doc.updatedAt, byId: doc.updatedBy }), current: true };
      const past = (doc.versions ?? []).map((v) => ({ ...v, current: false }));
      return [current, ...past].sort((a, b) => compareVersions(b.version, a.version));
    },

    /** Écarts de métadonnées entre deux versions (la courante ou une version conservée). */
    async compare(id, versionA, versionB) {
      const doc = await ctx.load(id);
      const [a, b] = [snapshotFor(doc, versionA), snapshotFor(doc, versionB)];
      if (!a || !b) throw new AppError('E_NOT_FOUND', 'Version introuvable.');
      return diffVersions(a, b);
    },

    /** Nouvelle version d'un document validé, publié ou obsolète (motif obligatoire). */
    async createVersion(id, { reason, bump = 'minor' } = {}) {
      auth.assertCan('documents.update');
      const why = reasonOf(reason);
      await ctx.load(id);
      const { after } = await ctx.mutate(
        id,
        (doc, { stamp, actor }) => {
          if (!VERSIONABLE.has(doc.status)) throw rule('Une nouvelle version se crée à partir d’un document validé, publié ou obsolète.');
          return advance(doc, { stamp, actor, reason: why, bump });
        },
        { permission: 'documents.update', action: 'document.version', reason: why },
      );
      await ctx.log('document.version', after, { reason: why, newValue: { version: after.version } });
      return ctx.display(after);
    },

    /** Restaure les métadonnées d'une version antérieure SOUS FORME DE NOUVELLE VERSION (rien n'est écrasé). */
    async restore(id, version, { reason } = {}) {
      auth.assertCan('documents.update');
      const why = reasonOf(reason);
      const doc = await ctx.load(id);
      const source = (doc.versions ?? []).find((v) => v.version === version);
      if (!source) throw new AppError('E_NOT_FOUND', 'Version introuvable.');
      const { after } = await ctx.mutate(
        id,
        (current, { stamp, actor }) => {
          if (!RESTORABLE.has(current.status)) throw rule('Cette version ne peut pas être restaurée dans l’état actuel du document.');
          const fields = Object.fromEntries(
            VERSIONED_FIELDS.filter((k) => k in source.fields).map((k) => [k, structuredClone(source.fields[k])]),
          );
          return advance(current, { stamp, actor, reason: why, bump: 'minor', fields });
        },
        { permission: 'documents.update', action: 'document.restore', reason: why },
      );
      await ctx.log('document.restore', after, { reason: why, oldValue: { restoredFrom: version }, newValue: { version: after.version } });
      return ctx.display(after);
    },
  };
}
