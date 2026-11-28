/**
 * Champs personnalisés (projets, tâches, risques, ressources, décisions) et listes de valeurs.
 * - Champs : écriture réservée à l'Administrateur ; clé, type et entité figés après création ; un champ s'archive, il ne se supprime jamais.
 * - Listes de valeurs : Administrateur, ou Gestionnaire si l'Administrateur lui a ouvert ce droit (réglage « managerRights »).
 * - `prepare` valide et calcule les valeurs d'une entité (formules, champs conditionnels) pour les services métier.
 * Chaque modification conserve d'abord la version précédente de la configuration et est journalisée.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { diffObjects } from '../../core/diff.js';
import { evaluateCondition } from './conditions.js';
import { limitedPermission as limitedRights } from './limited-rights.js';
import { captureInto } from './config-versions.js';
import { computeFormulas, validateDefinition, validateValues } from './custom-field-rules.js';

const invalid = (errors, subject = 'Le champ') =>
  new AppError('E_VALIDATION', `${subject} contient des erreurs : ${Object.values(errors).join(' ')}`, { details: { errors } });
const notFound = (what) => new AppError('E_NOT_FOUND', `${what} introuvable.`);

const FIELD_INPUT = [
  'entity',
  'key',
  'label',
  'description',
  'type',
  'options',
  'listId',
  'expression',
  'required',
  'showInList',
  'filterable',
  'exportable',
  'visibleWhen',
  'requiredWhen',
];
const FIELD_EDITABLE = [
  'label',
  'description',
  'options',
  'listId',
  'expression',
  'required',
  'showInList',
  'filterable',
  'exportable',
  'visibleWhen',
  'requiredWhen',
  'active',
  'order',
];
const IMMUTABLE = ['key', 'type', 'entity'];
const CODE = new RegExp('^[a-z0-9_-]{1,32}$', 'i');

const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
const trimText = (v) => (typeof v === 'string' ? v.trim() : v);

export function validateValueList(list, others = []) {
  const errors = {};
  const name = String(list.name ?? '').trim();
  if (!name || name.length > 60) errors.name = 'Le nom est obligatoire (60 caractères maximum).';
  else if (others.some((o) => o.id !== list.id && o.active !== false && o.name.toLowerCase() === name.toLowerCase()))
    errors.name = 'Une liste porte déjà ce nom.';
  const values = list.values ?? [];
  const active = values.filter((v) => v.active !== false);
  if (!active.length) errors.values = 'Une liste comporte au moins une valeur.';
  else if (values.some((v) => !CODE.test(v.code ?? '') || !String(v.label ?? '').trim() || v.label.length > 100))
    errors.values = 'Chaque valeur a un code (lettres, chiffres, - ou _) et un libellé de 100 caractères maximum.';
  else if (new Set(values.map((v) => v.code)).size !== values.length) errors.values = 'Les codes ne doivent pas se répéter.';
  return errors;
}

export function createCustomFieldsService({ repo, listResources, auth, audit, now = Date.now }) {
  const actorId = () => auth.state().user?.id ?? null;
  const log = (action, objectType, objectId, extra = {}) => audit.record({ action, actorId: actorId(), objectType, objectId, ...extra });

  const limitedPermission = (kind) => limitedRights({ repo, auth }, kind);

  async function write(label, mutate, permission = 'settings.global.update') {
    await repo.transact(
      (draft, { stamp, actor }) => {
        captureInto(draft, { label, stamp, actor, now: now() });
        mutate(draft);
      },
      { permission },
    );
  }

  const api = {
    async list({ entity, includeInactive = true } = {}) {
      const { customFields } = await repo.snapshot();
      return customFields
        .filter((d) => (!entity || (d.entity ?? 'project') === entity) && (includeInactive || d.active !== false))
        .map((d) => ({ ...d, entity: d.entity ?? 'project' }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    },

    async create(input, { dryRun = false } = {}) {
      auth.assertCan('settings.global.update');
      const { customFields, valueLists } = await repo.snapshot();
      const existing = customFields.map((d) => ({ ...d, entity: d.entity ?? 'project' }));
      const picked = strip(Object.fromEntries(FIELD_INPUT.filter((k) => input[k] !== undefined).map((k) => [k, trimText(input[k])])));
      const def = {
        required: false,
        showInList: false,
        filterable: false,
        exportable: true,
        ...picked,
        entity: picked.entity ?? 'project',
        id: newId('cfd', { now: now() }),
        active: true,
        order: existing.filter((d) => d.entity === (picked.entity ?? 'project')).length,
      };
      if (def.type !== 'list') {
        delete def.options;
        delete def.listId;
      }
      if (def.type !== 'formula') delete def.expression;
      const errors = validateDefinition(def, existing, { valueLists });
      if (Object.keys(errors).length) throw invalid(errors);
      const warnings = [];
      if (def.required || def.requiredWhen)
        warnings.push(
          'Champ obligatoire : il sera exigé à la création et lors de la modification des fiches concernées (les fiches existantes ne sont pas modifiées).',
        );
      if (dryRun) return { status: 'preview', preview: { changes: [{ path: def.key, before: undefined, after: def.label }], warnings } };
      await write(`Champ « ${def.key} »`, (draft) => draft.customFields.push(def));
      await log('customfield.create', 'custom-field', def.id, {
        newValue: { key: def.key, entity: def.entity, label: def.label, type: def.type, required: def.required },
      });
      return def;
    },

    async update(id, patch, { dryRun = false } = {}) {
      auth.assertCan('settings.global.update');
      const { customFields, valueLists } = await repo.snapshot();
      const all = customFields.map((d) => ({ ...d, entity: d.entity ?? 'project' }));
      const current = all.find((d) => d.id === id);
      if (!current) throw notFound('Champ personnalisé');
      for (const key of IMMUTABLE)
        if (key in patch && patch[key] !== current[key])
          throw invalid({
            [key]: `La ${key === 'key' ? 'clé' : key === 'type' ? 'type' : 'entité'} d’un champ existant ne peut pas être modifiée.`,
          });
      const changes = {};
      for (const k of FIELD_EDITABLE) if (k in patch) changes[k] = trimText(patch[k]);
      const next = strip({ ...current, ...changes });
      for (const k of ['visibleWhen', 'requiredWhen', 'description'])
        if (k in changes && (changes[k] === null || changes[k] === undefined)) delete next[k];
      const errors = validateDefinition(next, all, { valueLists });
      if (Object.keys(errors).length) throw invalid(errors);
      const { oldValue, newValue } = diffObjects(current, next);
      const warnings = [];
      if (next.required && !current.required)
        warnings.push('Le champ devient obligatoire : exigé lors de la prochaine modification des fiches concernées.');
      if (dryRun)
        return {
          status: 'preview',
          preview: { changes: Object.keys(newValue).map((path) => ({ path, before: oldValue[path], after: newValue[path] })), warnings },
        };
      if (!Object.keys(newValue).length) return current;
      await write(`Champ « ${current.key} »`, (draft) => {
        const index = draft.customFields.findIndex((d) => d.id === id);
        draft.customFields[index] = { ...strip({ ...draft.customFields[index], ...next }), entity: next.entity };
      });
      const archived = Object.keys(newValue).join() === 'active' && next.active === false;
      await log(archived ? 'customfield.archive' : 'customfield.update', 'custom-field', id, { oldValue, newValue });
      return next;
    },

    setActive(id, active) {
      return api.update(id, { active });
    },

    /**
     * Valeurs prêtes à être enregistrées : champs masqués retirés, formules calculées, règles contrôlées.
     * Lève E_VALIDATION (details.errors['custom.<clé>']) si une règle n'est pas respectée.
     */
    async prepare(entity, values, { entityValues = {}, previous = {} } = {}) {
      const { customFields, valueLists } = await repo.snapshot();
      const defs = customFields.map((d) => ({ ...d, entity: d.entity ?? 'project' })).filter((d) => d.entity === entity);
      const raw = values ?? {};
      if (!defs.length && !Object.keys(raw).length) return {};
      const all = { ...entityValues, ...raw };
      const hidden = new Set(defs.filter((d) => d.visibleWhen && !evaluateCondition(d.visibleWhen, all)).map((d) => d.key));
      const kept = Object.fromEntries(Object.entries(raw).filter(([k]) => !hidden.has(k)));
      const resourceIds =
        defs.some((d) => d.type === 'user' && d.active !== false) && listResources
          ? new Set((await listResources()).map((r) => r.id))
          : undefined;
      const errors = validateValues(entity, kept, defs, { resourceIds, valueLists }, { entityValues, previous });
      if (Object.keys(errors).length) throw invalid(errors, 'Les champs personnalisés');
      return computeFormulas(kept, defs);
    },

    // ---- Listes de valeurs ----
    async listValueLists({ includeArchived = false } = {}) {
      const { valueLists } = await repo.snapshot();
      return valueLists.filter((l) => includeArchived || l.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },

    async createValueList(input) {
      const permission = await limitedPermission('valueLists');
      const { valueLists } = await repo.snapshot();
      const list = {
        id: newId('lst', { now: now() }),
        name: String(input.name ?? '').trim(),
        values: (input.values ?? []).map((v) => ({ code: trimText(v.code), label: trimText(v.label), active: true })),
        active: true,
      };
      const errors = validateValueList(list, valueLists);
      if (Object.keys(errors).length) throw invalid(errors, 'La liste de valeurs');
      await write(`Liste « ${list.name} »`, (draft) => draft.valueLists.push(list), permission);
      await log('settings.valuelist.create', 'value-list', list.id, { newValue: { name: list.name, values: list.values.length } });
      return list;
    },

    /** Modifie le nom ou les valeurs ; une valeur retirée est désactivée (elle reste lisible dans les données existantes). */
    async updateValueList(id, patch) {
      const permission = await limitedPermission('valueLists');
      const { valueLists } = await repo.snapshot();
      const current = valueLists.find((l) => l.id === id);
      if (!current) throw notFound('Liste de valeurs');
      const next = { ...current };
      if (patch.name !== undefined) next.name = String(patch.name).trim();
      if (patch.values !== undefined) {
        const incoming = patch.values.map((v) => ({ code: trimText(v.code), label: trimText(v.label), active: true }));
        const codes = new Set(incoming.map((v) => v.code));
        next.values = [...incoming, ...current.values.filter((v) => !codes.has(v.code)).map((v) => ({ ...v, active: false }))];
      }
      const errors = validateValueList(next, valueLists);
      if (Object.keys(errors).length) throw invalid(errors, 'La liste de valeurs');
      await write(
        `Liste « ${current.name} »`,
        (draft) => (draft.valueLists[draft.valueLists.findIndex((l) => l.id === id)] = next),
        permission,
      );
      await log('settings.valuelist.update', 'value-list', id, {
        oldValue: { name: current.name, values: current.values.filter((v) => v.active !== false).length },
        newValue: { name: next.name, values: next.values.filter((v) => v.active !== false).length },
      });
      return next;
    },

    async archiveValueList(id) {
      const permission = await limitedPermission('valueLists');
      const { valueLists, customFields } = await repo.snapshot();
      const current = valueLists.find((l) => l.id === id);
      if (!current) throw notFound('Liste de valeurs');
      const users = customFields.filter((f) => f.listId === id && f.active !== false);
      if (users.length)
        throw invalid(
          { usage: `Liste utilisée par ${users.length} champ(s) actif(s) : ${users.map((f) => f.key).join(', ')}.` },
          'La liste de valeurs',
        );
      await write(`Liste « ${current.name} »`, (draft) => (draft.valueLists.find((l) => l.id === id).active = false), permission);
      await log('settings.valuelist.archive', 'value-list', id, { oldValue: { name: current.name } });
    },
  };
  return api;
}
