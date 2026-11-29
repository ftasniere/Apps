/**
 * Service « modèles de présentation » : modèle standard intégré (non modifiable, duplicable) et modèles de l'organisation
 * (créer, modifier, dupliquer, supprimer). Droits : créer, modifier, dupliquer = `weather.templates` ; supprimer = Administrateur.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { DEFAULT_PRESENTATION_TEMPLATE, DEFAULT_THEME, validateTemplate } from './pptx-deck.js';
import { invalid, notFound, rule } from '../weather/weather-context.js';

const FIELDS = ['name', 'description', 'theme', 'slides', 'footer', 'active'];
const pick = (input = {}) => Object.fromEntries(FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
const clean = (t) => ({
  ...t,
  name: String(t.name ?? '').trim(),
  description: String(t.description ?? '').trim(),
  theme: { ...DEFAULT_THEME, ...(t.theme ?? {}) },
});

/** @param {object} ctx @param {{ repo: object }} deps */
export function createPptxTemplateService(ctx, { repo }) {
  const { auth } = ctx;
  const builtIn = () => structuredClone(DEFAULT_PRESENTATION_TEMPLATE);
  async function find(id) {
    if (id === DEFAULT_PRESENTATION_TEMPLATE.id) return builtIn();
    const { templates } = await repo.snapshot();
    const found = templates.find((t) => t.id === id);
    if (!found) throw notFound('Modèle de présentation');
    return ctx.clone(found);
  }
  const check = (t) => {
    const errors = validateTemplate(t);
    if (Object.keys(errors).length) throw invalid(errors, 'Le modèle contient des erreurs : ');
  };
  const nextId = (prefix) => newId(prefix, { now: ctx.now() });

  return {
    /** Modèle standard d'abord, puis les modèles de l'organisation par nom. */
    async list({ activeOnly = false } = {}) {
      auth.assertCan('weather.read');
      const { templates } = await repo.snapshot();
      const own = ctx.clone(templates).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      return [builtIn(), ...own].filter((t) => !activeOnly || t.active !== false);
    },
    get: async (id) => {
      auth.assertCan('weather.read');
      return find(id);
    },
    async create(input) {
      auth.assertCan('weather.templates');
      const fields = clean({ active: true, slides: DEFAULT_PRESENTATION_TEMPLATE.slides, footer: '', ...pick(input) });
      check(fields);
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          created = {
            id: nextId('ptp'),
            ...fields,
            builtIn: false,
            version: 1,
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
            customFields: {},
            audit: [{ at: stamp, actorId: actor, action: 'presentation.template.create' }],
          };
          draft.templates.push(created);
        },
        { permission: 'weather.templates' },
      );
      await ctx.log('presentation.template.create', created, {
        objectType: 'presentation-template',
        newValue: { name: created.name, slides: created.slides.length },
      });
      return created;
    },
    async update(id, patch) {
      auth.assertCan('weather.templates');
      if (id === DEFAULT_PRESENTATION_TEMPLATE.id)
        throw rule('Le modèle standard n’est pas modifiable : dupliquez-le pour l’adapter.', 'builtIn');
      const current = await find(id);
      const next = clean({ ...current, ...pick(patch) });
      check(next);
      const { after } = await ctx.mutate(repo, 'templates', id, (t) => ({ ...t, ...pick(next), version: t.version + 1 }), {
        permission: 'weather.templates',
        action: 'presentation.template.update',
      });
      await ctx.log('presentation.template.update', after, {
        objectType: 'presentation-template',
        newValue: { version: after.version, fields: Object.keys(pick(patch)) },
      });
      return after;
    },
    async duplicate(id) {
      auth.assertCan('weather.templates');
      const source = await find(id);
      let copy;
      await repo.transact(
        (draft, { stamp, actor }) => {
          copy = {
            ...source,
            id: nextId('ptp'),
            name: `${source.name} (copie)`.slice(0, 120),
            builtIn: false,
            version: 1,
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
            customFields: {},
            audit: [{ at: stamp, actorId: actor, action: 'presentation.template.duplicate' }],
          };
          draft.templates.push(copy);
        },
        { permission: 'weather.templates' },
      );
      await ctx.log('presentation.template.duplicate', copy, { objectType: 'presentation-template', newValue: { from: id } });
      return copy;
    },
    /** Suppression : Administrateur seulement. Les présentations déjà générées ne sont pas touchées (le journal garde le nom du modèle). */
    async remove(id) {
      auth.assertCan('weather.templates.delete');
      if (id === DEFAULT_PRESENTATION_TEMPLATE.id) throw rule('Le modèle standard ne peut pas être supprimé.', 'builtIn');
      let removed;
      await repo.transact(
        (draft) => {
          const index = draft.templates.findIndex((t) => t.id === id);
          if (index === -1) throw new AppError('E_NOT_FOUND', 'Modèle de présentation introuvable ou non autorisé.');
          removed = draft.templates.splice(index, 1)[0];
        },
        { permission: 'weather.templates.delete' },
      );
      await ctx.log('presentation.template.delete', removed, {
        objectType: 'presentation-template',
        oldValue: { name: removed.name },
      });
    },
    validate: validateTemplate,
  };
}
