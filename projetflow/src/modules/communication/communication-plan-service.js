/** Service « plan de communication » : un plan par projet (objectifs, publics, messages clés, canaux), éléments planifiés et indicateurs. */
import { newId } from '../../core/ids.js';
import { LIMITS, isLate } from './communication-model.js';
import { validatePlan } from './communication-validators.js';
import { invalid, notFound } from './communication-context.js';

const PLAN_FIELDS = ['objectives', 'audiences', 'keyMessages', 'channels', 'frequency', 'ownerId', 'indicators', 'customFields'];
const ITEM_FIELDS = ['title', 'audience', 'channel', 'frequency', 'ownerId', 'dueDate', 'status', 'attachment'];
const pick = (input, keys) => Object.fromEntries(keys.filter((k) => input?.[k] !== undefined).map((k) => [k, input[k]]));
export const ITEM_STATUSES = Object.freeze([
  { code: 'planned', label: 'Prévu' },
  { code: 'cancelled', label: 'Annulé' },
]);

export function createCommunicationPlanService(ctx, { repo, communicationRepo, communications, customFields }) {
  const { auth } = ctx;
  const resourceIds = async () => new Set((await ctx.resources()).map((r) => r.id));

  async function find(projectId) {
    await ctx.project(projectId);
    const { plans } = await repo.snapshot();
    return plans.find((p) => p.projectId === projectId) ?? null;
  }

  async function write(projectId, change, { action }) {
    const p = await ctx.project(projectId);
    const ids = await resourceIds();
    let saved;
    await repo.transact(
      (draft, { stamp, actor }) => {
        let plan = draft.plans.find((x) => x.projectId === p.id);
        const fresh = !plan;
        if (fresh)
          plan = {
            id: newId('cpl', { now: ctx.now() }),
            projectId: p.id,
            objectives: [],
            audiences: [],
            keyMessages: [],
            channels: [],
            frequency: 'monthly',
            ownerId: null,
            items: [],
            indicators: [],
            customFields: {},
            audit: [],
            createdAt: stamp,
            createdBy: actor,
          };
        const next = change(ctx.clone(plan), { stamp, actor });
        const { valid, errors } = validatePlan(next, { resourceIds: ids });
        if (!valid) throw invalid(errors, 'Le plan de communication contient des erreurs : ');
        next.updatedAt = stamp;
        next.updatedBy = actor;
        ctx.pushAudit(next, { at: stamp, actorId: actor, action });
        if (fresh) draft.plans.push(next);
        else draft.plans[draft.plans.findIndex((x) => x.id === plan.id)] = next;
        saved = next;
      },
      { permission: 'communication.update' },
    );
    return saved;
  }

  return {
    get: (projectId) => find(projectId),

    /** Crée ou met à jour le plan du projet (un seul plan par projet). */
    async save(projectId, input) {
      auth.assertCan('communication.update');
      const changes = pick(input, PLAN_FIELDS);
      if (customFields && changes.customFields !== undefined)
        changes.customFields = await customFields.prepare('communication', changes.customFields, {});
      const plan = await write(projectId, (p) => ({ ...p, ...changes }), { action: 'commplan.save' });
      await ctx.log('commplan.save', plan, { objectType: 'communication-plan', newValue: { fields: Object.keys(changes) } });
      return plan;
    },

    async saveItem(projectId, item) {
      auth.assertCan('communication.update');
      let itemId = item.id;
      const plan = await write(
        projectId,
        (p) => {
          const index = item.id ? p.items.findIndex((i) => i.id === item.id) : -1;
          if (item.id && index === -1) throw notFound('Élément du plan');
          const base = index === -1 ? { id: newId('cpi', { now: ctx.now() }), status: 'planned', communicationId: null } : p.items[index];
          const next = { ...base, ...pick(item, ITEM_FIELDS) };
          itemId = next.id;
          if (index === -1) {
            if (p.items.length >= LIMITS.items) throw invalid({ items: `Au plus ${LIMITS.items} éléments planifiés.` });
            p.items.push(next);
          } else p.items[index] = next;
          return p;
        },
        { action: 'commplan.item' },
      );
      await ctx.log('commplan.item', plan, { objectType: 'communication-plan', newValue: { itemId } });
      return plan.items.find((i) => i.id === itemId);
    },
    async removeItem(projectId, itemId) {
      auth.assertCan('communication.update');
      const plan = await write(
        projectId,
        (p) => {
          if (!p.items.some((i) => i.id === itemId)) throw notFound('Élément du plan');
          return { ...p, items: p.items.filter((i) => i.id !== itemId) };
        },
        { action: 'commplan.item' },
      );
      await ctx.log('commplan.item', plan, { objectType: 'communication-plan', newValue: { removed: itemId } });
      return plan;
    },

    /** Transforme un élément planifié en communication BROUILLON (liée à l'élément) ; l'élément pointe vers elle. */
    async materialize(projectId, itemId) {
      auth.assertCan('communication.create');
      const plan = await find(projectId);
      const item = plan?.items.find((i) => i.id === itemId);
      if (!item) throw notFound('Élément du plan');
      if (item.communicationId) throw invalid({ item: 'Une communication existe déjà pour cet élément.' });
      const created = await communications.create({
        projectId,
        type: 'announcement',
        title: item.title,
        audience: item.audience,
        channel: item.channel,
        scheduledAt: item.dueDate ?? null,
        ownerId: item.ownerId ?? plan.ownerId ?? undefined,
        recurrence: item.frequency && item.frequency !== 'once' ? { frequency: item.frequency } : null,
        fromPlanItem: item.id,
      });
      await write(projectId, (p) => ({ ...p, items: p.items.map((i) => (i.id === itemId ? { ...i, communicationId: created.id } : i)) }), {
        action: 'commplan.item',
      });
      return created;
    },

    /** Indicateurs du plan : éléments prévus, réalisés (communication envoyée), en retard, en attente de validation. */
    async indicators(projectId) {
      const plan = await find(projectId);
      const { communications: all } = await communicationRepo.snapshot();
      const byId = new Map(all.map((c) => [c.id, c]));
      const today = ctx.today();
      const live = (plan?.items ?? []).filter((i) => i.status !== 'cancelled');
      const state = (i) => byId.get(i.communicationId);
      const done = live.filter((i) => state(i)?.status === 'sent');
      return {
        hasPlan: Boolean(plan),
        planned: live.length,
        done: done.length,
        late: live.filter(
          (i) => !done.includes(i) && ((state(i) && isLate(state(i), today)) || (!state(i) && i.dueDate && i.dueDate.slice(0, 10) < today)),
        ).length,
        awaitingValidation: live.filter((i) => state(i)?.status === 'in_review').length,
      };
    },
  };
}
