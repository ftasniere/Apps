/** Liens et traçabilité : rattachement d'un document aux objets du projet, documents liés d'un objet, orphelins. */
import { AppError } from '../../core/errors.js';
import { LINK_TYPES, isDeleted } from './document-model.js';
import { invalid, notFound } from './document-context.js';

export function createDocumentLinkService(ctx, { planning, governance }) {
  const { auth } = ctx;

  /** Identifiants des objets d'un projet, par type de lien (lus via les services propriétaires : droits et visibilité respectés). */
  async function idsOf(type, projectId) {
    switch (type) {
      case 'project':
        return [projectId];
      case 'deliverable':
        return ((await ctx.project(projectId)).deliverables ?? []).map((d) => d.id).filter(Boolean);
      case 'task':
      case 'phase':
      case 'milestone': {
        const data = await planning.service.load(projectId);
        if (type === 'milestone') return data.milestones.map((m) => m.id);
        return data.tasks.filter((t) => (type === 'phase' ? t.kind === 'phase' : t.kind !== 'phase')).map((t) => t.id);
      }
      case 'risk':
        return (await governance.risks.list(projectId)).map((r) => r.id);
      case 'decision':
        return (await governance.decisions.list(projectId)).map((d) => d.id);
      case 'change':
        return (await governance.changes.list(projectId)).map((c) => c.id);
      case 'meeting':
        return (await governance.meetings.list(projectId)).map((m) => m.id);
      default:
        return [];
    }
  }

  return {
    async link(id, { type, id: entityId } = {}) {
      auth.assertCan('documents.update');
      if (!LINK_TYPES.some((t) => t.code === type) || !entityId)
        throw invalid({ linkedEntities: 'Un lien doit indiquer un type connu et un identifiant.' }, '');
      const doc = await ctx.load(id);
      if (!(await idsOf(type, doc.projectId)).includes(entityId))
        throw invalid({ linkedEntities: 'Cet objet n’existe pas dans le projet du document.' }, '');
      const { after } = await ctx.mutate(
        id,
        (current) => {
          if (isDeleted(current)) throw notFound();
          if (current.linkedEntities.some((l) => l.type === type && l.id === entityId))
            throw invalid({ linkedEntities: 'Ce lien existe déjà.' }, '');
          return { ...current, linkedEntities: [...current.linkedEntities, { type, id: entityId }] };
        },
        { permission: 'documents.update' },
      );
      await ctx.log('document.link', after, { newValue: { type, id: entityId } });
      return ctx.display(after);
    },

    async unlink(id, { type, id: entityId } = {}) {
      auth.assertCan('documents.update');
      await ctx.load(id);
      const { after } = await ctx.mutate(
        id,
        (current) => {
          if (!current.linkedEntities.some((l) => l.type === type && l.id === entityId))
            throw new AppError('E_NOT_FOUND', 'Lien introuvable.');
          return { ...current, linkedEntities: current.linkedEntities.filter((l) => !(l.type === type && l.id === entityId)) };
        },
        { permission: 'documents.update' },
      );
      await ctx.log('document.unlink', after, { oldValue: { type, id: entityId } });
      return ctx.display(after);
    },

    /** Documents (autorisés) liés à un objet : alimente les panneaux des fiches risque, décision, jalon, tâche… */
    async forEntity(type, entityId) {
      const { documents } = await ctx.repo.snapshot();
      const out = [];
      for (const doc of documents.filter((d) => !isDeleted(d) && d.linkedEntities?.some((l) => l.type === type && l.id === entityId))) {
        try {
          out.push(ctx.display(await ctx.load(doc.id)));
        } catch {
          /* non autorisé pour ce profil : omis */
        }
      }
      return out;
    },

    /** Documents sans aucun lien, dans les projets visibles. */
    async orphans(projectId = null) {
      const { documents } = await ctx.repo.snapshot();
      const out = [];
      for (const doc of documents.filter(
        (d) => !isDeleted(d) && !(d.linkedEntities ?? []).length && (!projectId || d.projectId === projectId),
      )) {
        try {
          out.push(ctx.display(await ctx.load(doc.id)));
        } catch {
          /* non autorisé */
        }
      }
      return out;
    },
  };
}
