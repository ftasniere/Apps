/**
 * Service « parties prenantes » : annuaire par projet, influence et intérêt, soutien, engagement, interactions, matrice.
 * Suppression LOGIQUE (motif obligatoire, historique conservé). Une fiche « confidentielle » n'est visible que des Gestionnaires et
 * Administrateurs (règle d'interface et de service, pas une barrière : voir docs/security-review.md V1).
 * Les coordonnées sont une RÉFÉRENCE (adresse ou identifiant d'annuaire) ; elles sont lisibles par tout accès au dossier OneDrive.
 */
import { newId } from '../../core/ids.js';
import { normalizeText } from '../../core/text.js';
import { DEFAULT_THRESHOLD, LIMITS, buildMatrix, impactOf, quadrantOf } from './communication-model.js';
import { validateStakeholder } from './communication-validators.js';
import { invalid, notFound, rule } from './communication-context.js';

const FIELDS = [
  'name',
  'role',
  'organization',
  'influence',
  'interest',
  'supportLevel',
  'preferredChannel',
  'communicationFrequency',
  'contactReference',
  'notes',
  'confidential',
  'consent',
  'engagement',
  'customFields',
];
const pick = (input = {}) => Object.fromEntries(FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
const text = (v) => String(v ?? '').trim();

export function createStakeholderService(ctx, { repo, communicationRepo, customFields }) {
  const { auth, me } = ctx;

  async function threshold() {
    try {
      const { communicationSettings } = await communicationRepo.snapshot();
      return communicationSettings.find((s) => s.id === 'communication')?.stakeholderThreshold ?? DEFAULT_THRESHOLD;
    } catch {
      return DEFAULT_THRESHOLD;
    }
  }
  const canSeeConfidential = () => me().role !== 'user';
  const visible = (s) => !s.confidential || canSeeConfidential();

  async function load(id, { includeDeleted = false } = {}) {
    const { stakeholders } = await repo.snapshot();
    const found = stakeholders.find((s) => s.id === id);
    if (!found || (found.deletedAt && !includeDeleted) || !visible(found)) throw notFound('Partie prenante');
    try {
      await ctx.project(found.projectId);
    } catch {
      throw notFound('Partie prenante');
    }
    return ctx.clone(found);
  }
  const clean = (input) => {
    const out = pick(input);
    for (const k of ['name', 'role', 'organization', 'contactReference', 'notes']) if (typeof out[k] === 'string') out[k] = out[k].trim();
    return out;
  };
  const resourceIds = async () => new Set((await ctx.resources()).map((r) => r.id));

  return {
    /** Parties prenantes d'un projet, filtrées (texte, quadrant, soutien, canal), triées par impact décroissant. */
    async list(projectId, { text: query = '', quadrant, supportLevel, includeDeleted = false } = {}) {
      await ctx.project(projectId);
      const [{ stakeholders }, limit] = await Promise.all([repo.snapshot(), threshold()]);
      const q = normalizeText(query);
      return stakeholders
        .filter((s) => s.projectId === projectId && visible(s) && (includeDeleted ? me().role === 'admin' || !s.deletedAt : !s.deletedAt))
        .filter((s) => !quadrant || quadrantOf(s, limit) === quadrant)
        .filter((s) => !supportLevel || s.supportLevel === supportLevel)
        .filter((s) => !q || normalizeText(`${s.name} ${s.role ?? ''} ${s.organization ?? ''}`).includes(q))
        .map((s) => ({ ...ctx.clone(s), quadrant: quadrantOf(s, limit), impact: impactOf(s) }))
        .sort((a, b) => b.impact - a.impact || a.name.localeCompare(b.name, 'fr'));
    },
    get: (id) => load(id),

    async create(input) {
      auth.assertCan('communication.stakeholders');
      const p = await ctx.project(input.projectId);
      const ids = await resourceIds();
      const base = clean(input);
      if (customFields) base.customFields = await customFields.prepare('stakeholder', base.customFields, { entityValues: base });
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          const record = {
            id: newId('stk', { now: ctx.now() }),
            projectId: p.id,
            name: '',
            role: '',
            organization: '',
            supportLevel: 'neutral',
            preferredChannel: 'email',
            communicationFrequency: 'monthly',
            contactReference: '',
            notes: '',
            confidential: false,
            consent: null,
            engagement: { objective: '', actions: [] },
            interactions: [],
            deletedAt: null,
            customFields: {},
            ...base,
            audit: [{ at: stamp, actorId: actor, action: 'stakeholder.create' }],
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          };
          const { valid, errors } = validateStakeholder(record, { resourceIds: ids });
          if (!valid) throw invalid(errors, 'La partie prenante contient des erreurs : ');
          draft.stakeholders.push(record);
          created = record;
        },
        { permission: 'communication.stakeholders' },
      );
      await ctx.log('stakeholder.create', created, {
        objectType: 'stakeholder',
        newValue: { name: created.name, influence: created.influence, interest: created.interest },
      });
      return created;
    },

    async update(id, patch) {
      auth.assertCan('communication.stakeholders');
      const current = await load(id);
      const changes = clean(patch);
      if (customFields && changes.customFields !== undefined)
        changes.customFields = await customFields.prepare('stakeholder', changes.customFields, {
          entityValues: { ...current, ...changes },
          previous: current.customFields,
        });
      const ids = await resourceIds();
      const { after } = await ctx.mutate(
        repo,
        'stakeholders',
        id,
        (s) => {
          const next = { ...s, ...changes };
          const { valid, errors } = validateStakeholder(next, { resourceIds: ids });
          if (!valid) throw invalid(errors, 'La partie prenante contient des erreurs : ');
          return next;
        },
        { permission: 'communication.stakeholders', action: 'stakeholder.update' },
      );
      await ctx.log('stakeholder.update', after, { objectType: 'stakeholder', newValue: { fields: Object.keys(changes) } });
      return after;
    },

    /** Suppression logique : la fiche, ses interactions et son historique sont conservés ; les communications déjà envoyées aussi. */
    async remove(id, reason) {
      auth.assertCan('communication.stakeholders');
      if (!text(reason)) throw invalid({ reason: 'Un motif est obligatoire pour supprimer une partie prenante.' });
      await load(id);
      const { after } = await ctx.mutate(
        repo,
        'stakeholders',
        id,
        (s, { stamp }) => ({ ...s, deletedAt: stamp, deletedReason: text(reason) }),
        { permission: 'communication.stakeholders', action: 'stakeholder.delete', reason: text(reason) },
      );
      await ctx.log('stakeholder.delete', after, { objectType: 'stakeholder', reason: text(reason) });
      return after;
    },
    async restore(id) {
      auth.assertCan('communication.stakeholders');
      await load(id, { includeDeleted: true });
      const { after } = await ctx.mutate(repo, 'stakeholders', id, (s) => ({ ...s, deletedAt: null, deletedReason: '' }), {
        permission: 'communication.stakeholders',
        action: 'stakeholder.restore',
      });
      await ctx.log('stakeholder.restore', after, { objectType: 'stakeholder' });
      return after;
    },

    /** Historique des interactions (réunion, appel, courriel…) : les plus récentes en dernier, plafonné. */
    async addInteraction(id, { date, type = 'other', summary } = {}) {
      auth.assertCan('communication.stakeholders');
      const current = await load(id);
      if (current.deletedAt) throw rule('Cette partie prenante est supprimée.');
      const who = me();
      const { after } = await ctx.mutate(
        repo,
        'stakeholders',
        id,
        (s) => {
          const entry = {
            id: newId('int', { now: ctx.now() }),
            date: date ?? ctx.today(),
            type: text(type) || 'other',
            summary: text(summary),
            byId: who.id,
          };
          const next = { ...s, interactions: [...(s.interactions ?? []), entry].slice(-LIMITS.interactions) };
          const { valid, errors } = validateStakeholder(next, {});
          if (!valid) throw invalid(errors);
          return next;
        },
        { permission: 'communication.stakeholders', action: 'stakeholder.interaction' },
      );
      await ctx.log('stakeholder.interaction', after, { objectType: 'stakeholder' });
      return after;
    },

    /** Matrice influence × intérêt : grille 5×5, quadrants et seuil en vigueur. */
    async matrix(projectId) {
      const [list, limit] = await Promise.all([this.list(projectId), threshold()]);
      return { ...buildMatrix(list, limit), threshold: limit };
    },
    /** Parties prenantes les plus impactées (influence × intérêt), tous projets visibles ou un projet. */
    async mostImpacted(projectId = null, limit = 5) {
      const projects = await ctx.visibleProjects();
      const { stakeholders } = await repo.snapshot();
      return stakeholders
        .filter((s) => !s.deletedAt && visible(s) && projects.has(s.projectId) && (!projectId || s.projectId === projectId))
        .map((s) => ({ ...ctx.clone(s), impact: impactOf(s) }))
        .sort((a, b) => b.impact - a.impact || a.name.localeCompare(b.name, 'fr'))
        .slice(0, limit);
    },
  };
}
