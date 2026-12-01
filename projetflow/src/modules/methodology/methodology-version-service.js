/** Versionnage : nouvelle version (motif obligatoire), historique, comparaison, restauration non destructive. */
import { AppError } from '../../core/errors.js';
import { VERSIONED_FIELDS, compareVersions, diffVersions, snapshotOf } from './methodology-model.js';
import { advance } from './methodology-review-service.js';
import { invalid, rule } from './methodology-context.js';

const VERSIONABLE = new Set(['validated', 'published', 'obsolete']);
const RESTORABLE = new Set(['draft', 'validated', 'published', 'obsolete']);
const reasonOf = (reason) => {
  const text = String(reason ?? '').trim();
  if (!text) throw invalid({ reason: 'Le motif de modification est obligatoire.' }, '');
  return text;
};

export function createMethodologyVersionService(ctx, { repo, service }) {
  const snapshotFor = (card, version) =>
    version === card.version
      ? snapshotOf(card, { at: card.updatedAt, byId: card.updatedBy })
      : (card.versions ?? []).find((v) => v.version === version);
  return {
    /** Version courante en tête, puis les versions antérieures. */
    async history(id) {
      const card = await service.load(id);
      const current = { ...snapshotOf(card, { at: card.updatedAt, byId: card.updatedBy }), current: true };
      return [current, ...(card.versions ?? []).map((v) => ({ ...v, current: false }))].sort((a, b) =>
        compareVersions(b.version, a.version),
      );
    },
    async compare(id, versionA, versionB) {
      const card = await service.load(id);
      const [a, b] = [snapshotFor(card, versionA), snapshotFor(card, versionB)];
      if (!a || !b) throw new AppError('E_NOT_FOUND', 'Version introuvable.');
      return diffVersions(a, b);
    },
    /** Nouvelle version d'une fiche validée, publiée ou obsolète : la fiche redevient un brouillon (motif obligatoire). */
    async createVersion(id, { reason, bump = 'minor' } = {}) {
      await service.allow('update', 'methodology.update');
      const why = reasonOf(reason);
      await service.load(id);
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (card, { stamp, actor }) => {
          if (!VERSIONABLE.has(card.status)) throw rule('Une nouvelle version se crée à partir d’une fiche validée, publiée ou obsolète.');
          return advance(card, { stamp, actor, reason: why, bump });
        },
        { permission: 'methodology.update', action: 'methodology.version', reason: why },
      );
      await ctx.log('methodology.version', after, { objectType: 'methodology', reason: why, newValue: { version: after.version } });
      return service.display(after);
    },
    /** Restaure une version antérieure SOUS FORME DE NOUVELLE VERSION : rien n'est écrasé. */
    async restore(id, version, { reason } = {}) {
      await service.allow('update', 'methodology.update');
      const why = reasonOf(reason);
      const card = await service.load(id);
      const source = (card.versions ?? []).find((v) => v.version === version);
      if (!source) throw new AppError('E_NOT_FOUND', 'Version introuvable.');
      const { after } = await ctx.mutate(
        repo,
        'cards',
        id,
        (current, { stamp, actor }) => {
          if (!RESTORABLE.has(current.status)) throw rule('Cette version ne peut pas être restaurée dans l’état actuel de la fiche.');
          const fields = Object.fromEntries(
            VERSIONED_FIELDS.filter((k) => k in source.fields).map((k) => [k, structuredClone(source.fields[k])]),
          );
          return advance(current, { stamp, actor, reason: why, fields });
        },
        { permission: 'methodology.update', action: 'methodology.restore', reason: why },
      );
      await ctx.log('methodology.restore', after, {
        objectType: 'methodology',
        reason: why,
        oldValue: { restoredFrom: version },
        newValue: { version: after.version },
      });
      return service.display(after);
    },
  };
}
